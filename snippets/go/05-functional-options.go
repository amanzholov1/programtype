// @title: Functional options
// @level: 2
// @tags: pattern, options, constructor, config

package main

import (
	"fmt"
	"time"
)

type Server struct {
	host    string
	port    int
	timeout time.Duration
	maxConn int
	tls     bool
}

type Option func(*Server)

func WithPort(port int) Option {
	return func(s *Server) { s.port = port }
}

func WithTimeout(d time.Duration) Option {
	return func(s *Server) { s.timeout = d }
}

func WithMaxConn(n int) Option {
	return func(s *Server) { s.maxConn = n }
}

func WithTLS() Option {
	return func(s *Server) { s.tls = true }
}

func NewServer(host string, opts ...Option) *Server {
	s := &Server{
		host:    host,
		port:    8080,
		timeout: 30 * time.Second,
		maxConn: 100,
	}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

func (s *Server) String() string {
	scheme := "http"
	if s.tls {
		scheme = "https"
	}
	return fmt.Sprintf("%s://%s:%d (timeout=%s, maxConn=%d)",
		scheme, s.host, s.port, s.timeout, s.maxConn)
}

func main() {
	def := NewServer("localhost")
	custom := NewServer("api.local",
		WithPort(443),
		WithTLS(),
		WithTimeout(5*time.Second),
		WithMaxConn(1000),
	)
	fmt.Println(def)
	fmt.Println(custom)
}
