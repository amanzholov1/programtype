// @title: Context: timeout and cancel
// @level: 2
// @tags: context, select, timeout, cancellation

package main

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"time"
)

func fetch(ctx context.Context, url string) (string, error) {
	delay := time.Duration(rand.Intn(300)) * time.Millisecond
	select {
	case <-time.After(delay):
		return fmt.Sprintf("%s in %s", url, delay), nil
	case <-ctx.Done():
		return "", fmt.Errorf("fetch %s: %w", url, ctx.Err())
	}
}

func fetchAll(ctx context.Context, urls []string) []string {
	type res struct {
		body string
		err  error
	}
	ch := make(chan res, len(urls))
	for _, u := range urls {
		go func(u string) {
			body, err := fetch(ctx, u)
			ch <- res{body, err}
		}(u)
	}

	var out []string
	for range urls {
		r := <-ch
		if errors.Is(r.err, context.DeadlineExceeded) {
			out = append(out, "timeout")
			continue
		}
		out = append(out, r.body)
	}
	return out
}

func main() {
	timeout := 150 * time.Millisecond
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	urls := []string{"/users", "/orders", "/items", "/stats"}
	for _, line := range fetchAll(ctx, urls) {
		fmt.Println(line)
	}
}
