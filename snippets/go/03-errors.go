// @title: Errors: wrap, Is, As
// @level: 1
// @tags: errors, sentinel, custom error, wrapping

package main

import (
	"errors"
	"fmt"
)

var ErrNotFound = errors.New("not found")

type ValidationError struct {
	Field string
	Msg   string
}

func (e *ValidationError) Error() string {
	return fmt.Sprintf("invalid %s: %s", e.Field, e.Msg)
}

type User struct {
	ID    int
	Email string
}

var users = map[int]User{1: {ID: 1, Email: "ann@example.com"}}

func findUser(id int) (User, error) {
	if id <= 0 {
		return User{}, &ValidationError{Field: "id", Msg: "must be positive"}
	}
	u, ok := users[id]
	if !ok {
		return User{}, fmt.Errorf("user %d: %w", id, ErrNotFound)
	}
	return u, nil
}

func main() {
	for _, id := range []int{1, 2, -1} {
		u, err := findUser(id)
		var verr *ValidationError
		switch {
		case err == nil:
			fmt.Println("found:", u.Email)
		case errors.Is(err, ErrNotFound):
			fmt.Println("missing:", err)
		case errors.As(err, &verr):
			fmt.Println("bad input on field", verr.Field)
		default:
			fmt.Println("unexpected:", err)
		}
	}
}
