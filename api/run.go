package handler

import (
	lab "lastseat.bibhavadhikari.com.np/internal/httpapi"
	"net/http"
)

func Handler(w http.ResponseWriter, r *http.Request) { lab.Handler(w, r) }
