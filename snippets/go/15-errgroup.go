// @title: Errgroup: first error cancels all
// @level: 3
// @tags: concurrency, context, errgroup, sync.Once

package main

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"
)

type Group struct {
	wg     sync.WaitGroup
	once   sync.Once
	err    error
	cancel context.CancelFunc
	sem    chan struct{}
}

func WithContext(ctx context.Context, limit int) (*Group, context.Context) {
	ctx, cancel := context.WithCancel(ctx)
	return &Group{cancel: cancel, sem: make(chan struct{}, limit)}, ctx
}

func (g *Group) Go(f func() error) {
	g.wg.Add(1)
	g.sem <- struct{}{}
	go func() {
		defer func() {
			<-g.sem
			g.wg.Done()
		}()
		if err := f(); err != nil {
			g.once.Do(func() {
				g.err = err
				g.cancel()
			})
		}
	}()
}

func (g *Group) Wait() error {
	g.wg.Wait()
	g.cancel()
	return g.err
}

func task(ctx context.Context, id int) error {
	select {
	case <-time.After(time.Duration(id*40) * time.Millisecond):
		if id == 3 {
			return fmt.Errorf("task %d: %w", id, errors.New("boom"))
		}
		fmt.Println("task", id, "done")
		return nil
	case <-ctx.Done():
		fmt.Println("task", id, "cancelled")
		return ctx.Err()
	}
}

func main() {
	g, ctx := WithContext(context.Background(), 3)
	for i := 1; i <= 6; i++ {
		id := i
		g.Go(func() error { return task(ctx, id) })
	}
	if err := g.Wait(); err != nil {
		fmt.Println("first error:", err)
	}
}
