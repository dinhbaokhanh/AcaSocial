import os

import uvicorn

from step7_api import create_app


if __name__ == "__main__":
    port = int(os.environ.get("PGPORT", "5432"))
    uvicorn.run(create_app(use_postgres=True, postgres_port=port), host="0.0.0.0", port=8002)
