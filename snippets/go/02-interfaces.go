// @title: Interfaces and type switch
// @level: 1
// @tags: interface, polymorphism, type switch, stringer

package main

import (
	"fmt"
	"math"
)

type Shape interface {
	Area() float64
	Perimeter() float64
}

type Rect struct{ W, H float64 }

type Circle struct{ R float64 }

func (r Rect) Area() float64      { return r.W * r.H }
func (r Rect) Perimeter() float64 { return 2 * (r.W + r.H) }

func (c Circle) Area() float64      { return math.Pi * c.R * c.R }
func (c Circle) Perimeter() float64 { return 2 * math.Pi * c.R }

func (c Circle) String() string { return fmt.Sprintf("Circle(r=%.1f)", c.R) }

func describe(s Shape) string {
	switch v := s.(type) {
	case Rect:
		if v.W == v.H {
			return "square"
		}
		return "rectangle"
	case Circle:
		return v.String()
	default:
		return "unknown"
	}
}

func largest(shapes []Shape) Shape {
	var best Shape
	for _, s := range shapes {
		if best == nil || s.Area() > best.Area() {
			best = s
		}
	}
	return best
}

func main() {
	shapes := []Shape{Rect{3, 4}, Circle{2}, Rect{5, 5}}
	for _, s := range shapes {
		fmt.Printf("%-14s area=%6.2f\n", describe(s), s.Area())
	}
	fmt.Println("largest:", describe(largest(shapes)))

	var _ fmt.Stringer = Circle{}
}
