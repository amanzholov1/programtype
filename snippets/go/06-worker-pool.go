// @title: Worker pool
// @level: 2
// @tags: concurrency, goroutine, channel, waitgroup

package main

import (
	"fmt"
	"sync"
	"time"
)

type Job struct {
	ID int
	N  int
}

type Result struct {
	JobID  int
	Value  int
	Worker int
}

func worker(id int, jobs <-chan Job, out chan<- Result, wg *sync.WaitGroup) {
	defer wg.Done()
	for job := range jobs {
		time.Sleep(10 * time.Millisecond)
		out <- Result{JobID: job.ID, Value: job.N * job.N, Worker: id}
	}
}

func main() {
	const numWorkers = 4
	const numJobs = 12

	jobs := make(chan Job, numJobs)
	results := make(chan Result, numJobs)
	var wg sync.WaitGroup

	for w := 1; w <= numWorkers; w++ {
		wg.Add(1)
		go worker(w, jobs, results, &wg)
	}

	for i := 1; i <= numJobs; i++ {
		jobs <- Job{ID: i, N: i}
	}
	close(jobs)

	go func() {
		wg.Wait()
		close(results)
	}()

	sum := 0
	for r := range results {
		fmt.Printf("job %2d -> %3d (worker %d)\n", r.JobID, r.Value, r.Worker)
		sum += r.Value
	}
	fmt.Println("sum:", sum)
}
