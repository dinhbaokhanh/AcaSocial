from contextlib import contextmanager, suppress
from dataclasses import dataclass
import json
from pathlib import Path
import subprocess
from threading import Lock


class PostgresError(ConnectionError):
    pass


@dataclass
class QueryResult:
    rows: list
    rowcount: int

    def fetchone(self):
        return next(iter(self.rows), None)

    def fetchall(self):
        return self.rows


class PostgresConnection:
    def __init__(self, acasocial_path, port):
        launcher = Path(__file__).with_name('postgres_bridge.cjs')
        self.lock = Lock()
        self.process = subprocess.Popen(
            ['node', str(launcher), str(acasocial_path) if acasocial_path is not None else '', str(port)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            encoding='utf-8',
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )

    def request(self, operation, **payload):
        try:
            self.process.stdin.write(json.dumps({'operation': operation, **payload}) + '\n')
            self.process.stdin.flush()
            line = self.process.stdout.readline()
        except OSError as error:
            raise PostgresError('Mất kết nối với tiến trình PostgreSQL Step 7.') from error
        if not line:
            raise PostgresError('Tiến trình PostgreSQL Step 7 đã dừng.')
        reply = json.loads(line)
        if 'error' in reply:
            raise PostgresError(f"PostgreSQL Step 7: {reply['error']}")
        return reply

    @contextmanager
    def transaction(self):
        with self.lock:
            self.request('begin')
            try:
                yield self
            except BaseException:
                with suppress(PostgresError):
                    self.request('rollback')
                raise
            else:
                self.request('commit')

    def execute(self, sql, parameters=()):
        parts = sql.split('?')
        statement = parts[0] + ''.join(f'${index}{part}' for index, part in enumerate(parts[1:], 1))
        reply = self.request('query', sql=statement, parameters=parameters)
        return QueryResult(reply['rows'], reply['rowcount'])

    def close(self):
        with suppress(OSError):
            self.process.stdin.close()
        try:
            self.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.process.terminate()
            self.process.wait()
        finally:
            self.process.stdout.close()
