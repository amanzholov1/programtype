// @title: Pipeline: fan-out, fan-in
// @level: 2
// @tags: concurrency, channel, pipeline, generator

package main

import (
	"fmt"
	"sync"
)

func generate(nums ...int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for _, n := range nums {
			out <- n
		}
	}()
	return out
}

func square(in <-chan int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for n := range in {
			out <- n * n
		}
	}()
	return out
}

func merge(chans ...<-chan int) <-chan int {
	out := make(chan int)
	var wg sync.WaitGroup
	wg.Add(len(chans))
	for _, c := range chans {
		go func(c <-chan int) {
			defer wg.Done()
			for v := range c {
				out <- v
			}
		}(c)
	}
	go func() {
		wg.Wait()
		close(out)
	}()
	return out
}

func main() {
	src := generate(1, 2, 3, 4, 5, 6, 7, 8)

	workers := make([]<-chan int, 3)
	for i := range workers {
		workers[i] = square(src)
	}

	total := 0
	for v := range merge(workers...) {
		total += v
	}
	fmt.Println("sum of squares:", total)
}
