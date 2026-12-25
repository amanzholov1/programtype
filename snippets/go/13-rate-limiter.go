// @title: Token bucket rate limiter
// @level: 3
// @tags: rate limit, mutex, time, concurrency

package main

import (
	"fmt"
	"sync"
	"time"
)

type TokenBucket struct {
	mu       sync.Mutex
	capacity float64
	tokens   float64
	rate     float64
	last     time.Time
}

func NewTokenBucket(rate float64, burst int) *TokenBucket {
	return &TokenBucket{
		capacity: float64(burst),
		tokens:   float64(burst),
		rate:     rate,
		last:     time.Now(),
	}
}

func (b *TokenBucket) refill(now time.Time) {
	elapsed := now.Sub(b.last).Seconds()
	b.tokens = min(b.capacity, b.tokens+elapsed*b.rate)
	b.last = now
}

func (b *TokenBucket) Allow() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.refill(time.Now())
	if b.tokens >= 1 {
		b.tokens--
		return true
	}
	return false
}

func (b *TokenBucket) Wait() {
	for !b.Allow() {
		b.mu.Lock()
		missing := 1 - b.tokens
		b.mu.Unlock()
		time.Sleep(time.Duration(missing / b.rate * float64(time.Second)))
	}
}

func main() {
	limiter := NewTokenBucket(10, 3)

	allowed := 0
	for i := 0; i < 10; i++ {
		if limiter.Allow() {
			allowed++
		}
	}
	fmt.Println("burst allowed:", allowed)

	start := time.Now()
	var wg sync.WaitGroup
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			limiter.Wait()
			at := time.Since(start).Round(time.Millisecond)
			fmt.Printf("req %d at %v\n", id, at)
		}(i)
	}
	wg.Wait()
}
