# Convenience targets. Everything also works with plain npm commands (see README).
#
#   make                                  install + test + build
#   make test                             run the unit and golden tests
#   make dev                              start the web UI (http://localhost:5179)
#   make run FILE=examples/sample.mini    compile one file in the terminal
#   make golden                           regenerate tests/programs/*.expected.txt
#   make clean                            remove build and coverage output

FILE ?= examples/sample.mini

.PHONY: all install test lint build dev run golden coverage clean

all: install test build

install:
	npm install

test:
	npm test

lint:
	npm run lint

build:
	npm run build

dev:
	npm run dev

run:
	npm run compile -- $(FILE)

golden:
	npm run golden

coverage:
	npm run coverage

clean:
	rm -rf dist coverage
