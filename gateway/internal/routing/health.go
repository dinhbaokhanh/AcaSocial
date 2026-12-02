package routing

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/dinhbaokhanh/AcaSocial/gateway/internal/middleware"
)

type serviceHealth struct {
	Status       string            `json:"status"`
	Dependencies map[string]string `json:"dependencies"`
}

func probeService(ctx context.Context, client *http.Client, host string) serviceHealth {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(host, "/")+"/health", nil)
	if err != nil {
		return serviceHealth{Status: "unknown"}
	}
	resp, err := client.Do(req)
	if err != nil {
		return serviceHealth{Status: "unreachable"}
	}
	defer resp.Body.Close()

	var health serviceHealth
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&health); err != nil {
		return serviceHealth{Status: "unknown"}
	}
	if resp.StatusCode == http.StatusOK && health.Status == "ok" && len(health.Dependencies) > 0 {
		return health
	}
	if health.Status == "degraded" && resp.StatusCode == http.StatusServiceUnavailable {
		return health
	}
	return serviceHealth{Status: "unknown"}
}

func newHealthHandler(hosts map[string]string) http.HandlerFunc {
	client := &http.Client{Timeout: 2 * time.Second}
	var lock sync.Mutex
	var expires time.Time
	var cached map[string]any
	var cachedStatus int

	return func(w http.ResponseWriter, _ *http.Request) {
		lock.Lock()
		if time.Now().After(expires) {
			cached, cachedStatus = checkReadiness(client, hosts)
			expires = time.Now().Add(5 * time.Second)
		}
		result, status := cached, cachedStatus
		lock.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(result)
	}
}

func checkReadiness(client *http.Client, hosts map[string]string) (map[string]any, int) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	type probe struct {
		name string
		health serviceHealth
	}
	results := make(chan probe, len(hosts)+1)
	for name, host := range hosts {
		go func() { results <- probe{name, probeService(ctx, client, host)} }()
	}
	go func() {
		status := "not_configured"
		if middleware.RedisClient != nil {
			status = "ok"
			if err := middleware.RedisClient.Ping(ctx).Err(); err != nil {
				status = "unreachable"
			}
		}
		results <- probe{"redis", serviceHealth{Status: status}}
	}()

	checks := map[string]any{"status": "ok"}
	dependencies := map[string]map[string]string{}
	httpStatus := http.StatusOK
	for range len(hosts) + 1 {
		result := <-results
		checks[result.name] = result.health.Status
		if len(result.health.Dependencies) > 0 {
			dependencies[result.name] = result.health.Dependencies
		}
		if result.health.Status != "ok" {
			checks["status"] = "degraded"
			httpStatus = http.StatusServiceUnavailable
		}
	}
	checks["dependencies"] = dependencies
	return checks, httpStatus
}
