// @title: Structs, slices, maps
// @level: 1
// @tags: struct, method, slice, map, range

package main

import (
	"fmt"
	"sort"
)

type Product struct {
	Name  string
	Price float64
	Qty   int
}

type Inventory struct {
	items map[string]*Product
}

func NewInventory() *Inventory {
	return &Inventory{items: make(map[string]*Product)}
}

func (inv *Inventory) Add(name string, price float64, qty int) {
	if p, ok := inv.items[name]; ok {
		p.Qty += qty
		return
	}
	inv.items[name] = &Product{Name: name, Price: price, Qty: qty}
}

func (inv *Inventory) Total() float64 {
	var sum float64
	for _, p := range inv.items {
		sum += p.Price * float64(p.Qty)
	}
	return sum
}

func (inv *Inventory) Sorted() []Product {
	out := make([]Product, 0, len(inv.items))
	for _, p := range inv.items {
		out = append(out, *p)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Name < out[j].Name
	})
	return out
}

func main() {
	inv := NewInventory()
	inv.Add("keyboard", 120, 2)
	inv.Add("mouse", 40, 3)
	inv.Add("keyboard", 120, 1)

	for _, p := range inv.Sorted() {
		fmt.Printf("%-10s %3d x %6.2f\n", p.Name, p.Qty, p.Price)
	}
	fmt.Printf("total: %.2f\n", inv.Total())
}
