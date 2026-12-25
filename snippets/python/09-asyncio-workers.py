# @title: Asyncio worker pool
# @level: 3
# @tags: asyncio, queue, semaphore, concurrency, gather

import asyncio
import random
from dataclasses import dataclass


@dataclass
class Job:
    id: int
    url: str


async def fetch(job: Job, limit: asyncio.Semaphore) -> str:
    async with limit:
        await asyncio.sleep(random.uniform(0.01, 0.05))
        if job.id % 7 == 0:
            raise TimeoutError(job.url)
        return f"{job.url}: 200"


async def worker(
    name: str,
    queue: asyncio.Queue[Job],
    results: list[str],
    limit: asyncio.Semaphore,
) -> None:
    while True:
        job = await queue.get()
        try:
            body = await asyncio.wait_for(fetch(job, limit), timeout=1)
            results.append(f"{name} {body}")
        except TimeoutError as exc:
            results.append(f"{name} timeout {exc}")
        finally:
            queue.task_done()


async def main() -> None:
    queue: asyncio.Queue[Job] = asyncio.Queue()
    results: list[str] = []
    limit = asyncio.Semaphore(3)

    for i in range(1, 15):
        queue.put_nowait(Job(i, f"/api/items/{i}"))

    workers = [
        asyncio.create_task(worker(f"w{n}", queue, results, limit))
        for n in range(4)
    ]
    await queue.join()
    for w in workers:
        w.cancel()
    await asyncio.gather(*workers, return_exceptions=True)

    print(*results, sep="\n")


if __name__ == "__main__":
    asyncio.run(main())
