// @title: Own map: hash table with chaining
// @level: 3
// @tags: generics, hash table, fnv, resize, data structure

package main

import (
	"fmt"
	"hash/fnv"
)

type entry[V any] struct {
	key  string
	val  V
	next *entry[V]
}

type HashMap[V any] struct {
	buckets []*entry[V]
	size    int
}

func NewHashMap[V any]() *HashMap[V] {
	return &HashMap[V]{buckets: make([]*entry[V], 8)}
}

func (m *HashMap[V]) index(key string, n int) int {
	h := fnv.New64a()
	h.Write([]byte(key))
	return int(h.Sum64() % uint64(n))
}

func (m *HashMap[V]) Set(key string, val V) {
	if float64(m.size+1) > float64(len(m.buckets))*0.75 {
		m.resize(len(m.buckets) * 2)
	}
	i := m.index(key, len(m.buckets))
	for e := m.buckets[i]; e != nil; e = e.next {
		if e.key == key {
			e.val = val
			return
		}
	}
	m.buckets[i] = &entry[V]{key: key, val: val, next: m.buckets[i]}
	m.size++
}

func (m *HashMap[V]) Get(key string) (V, bool) {
	for e := m.buckets[m.index(key, len(m.buckets))]; e != nil; e = e.next {
		if e.key == key {
			return e.val, true
		}
	}
	var zero V
	return zero, false
}

func (m *HashMap[V]) Delete(key string) bool {
	i := m.index(key, len(m.buckets))
	for p := &m.buckets[i]; *p != nil; p = &(*p).next {
		if (*p).key == key {
			*p = (*p).next
			m.size--
			return true
		}
	}
	return false
}

func (m *HashMap[V]) resize(n int) {
	next := make([]*entry[V], n)
	for _, head := range m.buckets {
		for e := head; e != nil; {
			following := e.next
			i := m.index(e.key, n)
			e.next = next[i]
			next[i] = e
			e = following
		}
	}
	m.buckets = next
}

func (m *HashMap[V]) Len() int { return m.size }

func main() {
	m := NewHashMap[int]()
	for i, w := range []string{"go", "rust", "zig", "c", "odin", "nim"} {
		m.Set(w, i)
	}
	m.Set("go", 100)
	m.Delete("c")

	v, ok := m.Get("go")
	fmt.Println("go:", v, ok)
	_, ok = m.Get("c")
	fmt.Println("c present:", ok)
	fmt.Println("len:", m.Len(), "buckets:", len(m.buckets))
}
