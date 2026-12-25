// @title: Own slice: generic Vector
// @level: 2
// @tags: generics, data structure, slice, amortized growth

package main

import (
	"fmt"
	"strings"
)

type Vector[T any] struct {
	data []T
	size int
}

func NewVector[T any](capacity int) *Vector[T] {
	if capacity < 1 {
		capacity = 1
	}
	return &Vector[T]{data: make([]T, capacity)}
}

func (v *Vector[T]) grow() {
	next := make([]T, len(v.data)*2)
	copy(next, v.data[:v.size])
	v.data = next
}

func (v *Vector[T]) Push(x T) {
	if v.size == len(v.data) {
		v.grow()
	}
	v.data[v.size] = x
	v.size++
}

func (v *Vector[T]) Get(i int) T {
	if i < 0 || i >= v.size {
		panic(fmt.Sprintf("index %d out of range [0:%d]", i, v.size))
	}
	return v.data[i]
}

func (v *Vector[T]) Pop() (T, bool) {
	var zero T
	if v.size == 0 {
		return zero, false
	}
	v.size--
	x := v.data[v.size]
	v.data[v.size] = zero
	return x, true
}

func (v *Vector[T]) Len() int { return v.size }
func (v *Vector[T]) Cap() int { return len(v.data) }

func Map[T, U any](v *Vector[T], f func(T) U) *Vector[U] {
	out := NewVector[U](v.Len())
	for i := 0; i < v.Len(); i++ {
		out.Push(f(v.Get(i)))
	}
	return out
}

func Filter[T any](v *Vector[T], keep func(T) bool) *Vector[T] {
	out := NewVector[T](v.Len())
	for i := 0; i < v.Len(); i++ {
		if x := v.Get(i); keep(x) {
			out.Push(x)
		}
	}
	return out
}

func main() {
	v := NewVector[int](2)
	for i := 1; i <= 10; i++ {
		v.Push(i)
		fmt.Printf("len=%2d cap=%2d\n", v.Len(), v.Cap())
	}
	even := Filter(v, func(x int) bool { return x%2 == 0 })
	words := Map(even, func(x int) string { return strings.Repeat("*", x) })
	for i := 0; i < words.Len(); i++ {
		fmt.Println(words.Get(i))
	}
}
