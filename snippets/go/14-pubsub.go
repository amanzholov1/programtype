// @title: Pub/Sub broker
// @level: 3
// @tags: concurrency, rwmutex, channel, observer

package main

import (
	"fmt"
	"sync"
)

type Message struct {
	Topic string
	Body  string
}

type Broker struct {
	mu     sync.RWMutex
	subs   map[string]map[chan Message]struct{}
	closed bool
}

func NewBroker() *Broker {
	return &Broker{subs: make(map[string]map[chan Message]struct{})}
}

func (b *Broker) Subscribe(topic string, buf int) (<-chan Message, func()) {
	ch := make(chan Message, buf)
	b.mu.Lock()
	if b.subs[topic] == nil {
		b.subs[topic] = make(map[chan Message]struct{})
	}
	b.subs[topic][ch] = struct{}{}
	b.mu.Unlock()

	var once sync.Once
	unsubscribe := func() {
		once.Do(func() {
			b.mu.Lock()
			defer b.mu.Unlock()
			if _, ok := b.subs[topic][ch]; ok {
				delete(b.subs[topic], ch)
				close(ch)
			}
		})
	}
	return ch, unsubscribe
}

func (b *Broker) Publish(topic, body string) int {
	b.mu.RLock()
	defer b.mu.RUnlock()
	if b.closed {
		return 0
	}
	sent := 0
	for ch := range b.subs[topic] {
		select {
		case ch <- Message{Topic: topic, Body: body}:
			sent++
		default:
		}
	}
	return sent
}

func (b *Broker) Close() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closed = true
	for _, set := range b.subs {
		for ch := range set {
			close(ch)
		}
	}
	b.subs = nil
}

func main() {
	b := NewBroker()
	orders, _ := b.Subscribe("orders", 8)
	audit, unsub := b.Subscribe("orders", 8)

	b.Publish("orders", "created #1")
	unsub()
	b.Publish("orders", "paid #1")
	b.Close()

	for m := range orders {
		fmt.Println("orders:", m.Body)
	}
	for m := range audit {
		fmt.Println("audit:", m.Body)
	}
}
