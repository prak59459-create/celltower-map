// Streams the official OSM planet PBF from the OSM S3 bucket and extracts telecom objects in a bbox.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"sync"
	"sync/atomic"
	"time"

	"github.com/klauspost/compress/zlib"
)

const chunk = 32 << 20

var url string
var bytesDone int64

type bb struct{ w, s, e, n float64 }

var box = bb{122.0, 20.0, 154.5, 46.0}

func get(a, b int64) []byte { // inclusive a, exclusive b
	for try := 0; ; try++ {
		req, _ := http.NewRequest("GET", url, nil)
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", a, b-1))
		r, err := http.DefaultClient.Do(req)
		if err == nil {
			d, e2 := io.ReadAll(r.Body)
			r.Body.Close()
			if e2 == nil && r.StatusCode == 206 && int64(len(d)) == b-a {
				atomic.AddInt64(&bytesDone, b-a)
				return d
			}
			err = fmt.Errorf("status %d len %d %v", r.StatusCode, len(d), e2)
		}
		if try > 8 {
			panic(err)
		}
		time.Sleep(time.Duration(1<<try) * 500 * time.Millisecond)
	}
}

type pb struct{ b []byte }

func (p *pb) v() uint64 {
	var x uint64
	var s uint
	for i, c := range p.b {
		x |= uint64(c&0x7f) << s
		if c < 0x80 {
			p.b = p.b[i+1:]
			return x
		}
		s += 7
	}
	panic("varint")
}
func zz(u uint64) int64 { return int64(u>>1) ^ -int64(u&1) }
func (p *pb) next() (f int, d []byte, u uint64) {
	k := p.v()
	f = int(k >> 3)
	switch k & 7 {
	case 0:
		u = p.v()
	case 2:
		n := p.v()
		d = p.b[:n]
		p.b = p.b[n:]
	case 5:
		p.b = p.b[4:]
	case 1:
		p.b = p.b[8:]
	default:
		panic("wire")
	}
	return
}

type Obj struct {
	T    string            `json:"t"`
	ID   int64             `json:"id"`
	Lat  float64           `json:"lat"`
	Lon  float64           `json:"lon"`
	Tags map[string]string `json:"tags"`
	Refs []int64           `json:"refs,omitempty"`
	TS   int64             `json:"ts,omitempty"`
}

type handler struct {
	needNodes map[int64]bool
	ways      bool
	mu        sync.Mutex
	out       []Obj
	coords    map[int64][2]float64
	last      map[int64]string // first element kind per blob offset
}

func match(st [][]byte, keyOK, manmadeV []bool, k, v int) bool {
	return keyOK[k] || (bytes.Equal(st[k], []byte("man_made")) && manmadeV[v])
}

func (h *handler) block(d []byte) {
	p := pb{d}
	var st [][]byte
	var groups [][]byte
	gran, dgran := int64(100), int64(1000)
	var lato, lono int64
	for len(p.b) > 0 {
		f, x, u := p.next()
		switch f {
		case 1:
			q := pb{x}
			for len(q.b) > 0 {
				_, s, _ := q.next()
				st = append(st, s)
			}
		case 2:
			groups = append(groups, x)
		case 17:
			gran = int64(u)
		case 18:
			dgran = int64(u)
		case 19:
			lato = int64(u)
		case 20:
			lono = int64(u)
		}
	}
	_ = dgran
	kOK := make([]bool, len(st))
	mv := make([]bool, len(st))
	any := false
	for i, s := range st {
		if bytes.HasPrefix(s, []byte("communication:")) || bytes.Equal(s, []byte("telecom")) || bytes.Equal(s, []byte("communication")) || bytes.HasPrefix(s, []byte("telecom:")) || bytes.HasPrefix(s, []byte("tower:type")) {
			kOK[i] = true
			any = true
		}
		switch string(s) {
		case "mast", "tower", "communications_tower", "antenna", "communication_tower", "telecoms_mast":
			mv[i] = true
			any = true
		}
	}
	conv := func(la, lo int64) (float64, float64) {
		return 1e-9 * float64(lato+gran*la), 1e-9 * float64(lono+gran*lo)
	}
	var res []Obj
	co := map[int64][2]float64{}
	for _, g := range groups {
		q := pb{g}
		for len(q.b) > 0 {
			f, x, _ := q.next()
			switch f {
			case 1:
				if !h.ways {
					panic("plain nodes not supported")
				}
			case 2:
				if h.ways {
					continue
				}
				var idb, lab, lob, kvb []byte
				r := pb{x}
				for len(r.b) > 0 {
					f, y, _ := r.next()
					switch f {
					case 1:
						idb = y
					case 8:
						lab = y
					case 9:
						lob = y
					case 10:
						kvb = y
					}
				}
				a, b, c, kv := pb{idb}, pb{lab}, pb{lob}, pb{kvb}
				var id, la, lo int64
				for len(a.b) > 0 {
					id += zz(a.v())
					la += zz(b.v())
					lo += zz(c.v())
					if h.needNodes[id] {
						x, y := conv(la, lo)
						co[id] = [2]float64{x, y}
					}
					if len(kvb) == 0 {
						continue
					}
					m := false
					start := kv
					for {
						k := kv.v()
						if k == 0 {
							break
						}
						v := kv.v()
						if any && match(st, kOK, mv, int(k), int(v)) {
							m = true
						}
					}
					if m {
						x, y := conv(la, lo)
						if x >= box.s && x <= box.n && y >= box.w && y <= box.e {
							t := map[string]string{}
							for {
								k := start.v()
								if k == 0 {
									break
								}
								v := start.v()
								t[string(st[k])] = string(st[v])
							}
							res = append(res, Obj{T: "n", ID: id, Lat: x, Lon: y, Tags: t})
						}
					}
				}
			case 3:
				if !h.ways || !any {
					continue
				}
				var id int64
				var kb, vb, rb []byte
				r := pb{x}
				for len(r.b) > 0 {
					f, y, u := r.next()
					switch f {
					case 1:
						id = int64(u)
					case 2:
						kb = y
					case 3:
						vb = y
					case 8:
						rb = y
					}
				}
				k, v := pb{kb}, pb{vb}
				t := map[string]string{}
				m := false
				for len(k.b) > 0 {
					a, b := int(k.v()), int(v.v())
					if match(st, kOK, mv, a, b) {
						m = true
					}
					t[string(st[a])] = string(st[b])
				}
				if m {
					o := Obj{T: "w", ID: id, Tags: t}
					rr := pb{rb}
					var n int64
					for len(rr.b) > 0 {
						n += zz(rr.v())
						o.Refs = append(o.Refs, n)
					}
					res = append(res, o)
				}
			}
		}
	}
	if len(res)+len(co) > 0 {
		h.mu.Lock()
		h.out = append(h.out, res...)
		for k, v := range co {
			h.coords[k] = v
		}
		h.mu.Unlock()
	}
}

func inflate(blob []byte) []byte {
	p := pb{blob}
	var raw []byte
	var z []byte
	var n uint64
	for len(p.b) > 0 {
		f, d, u := p.next()
		switch f {
		case 1:
			raw = d
		case 2:
			n = u
		case 3:
			z = d
		}
	}
	if raw != nil {
		return raw
	}
	if z == nil {
		panic("unsupported blob compression")
	}
	r, err := zlib.NewReader(bytes.NewReader(z))
	if err != nil {
		panic(err)
	}
	out := make([]byte, n)
	if _, err = io.ReadFull(r, out); err != nil {
		panic(err)
	}
	return out
}

// kind of first element in block: 'n','w','r'
func kind(d []byte) byte {
	p := pb{d}
	for len(p.b) > 0 {
		f, x, _ := p.next()
		if f == 2 && len(x) > 0 {
			q := pb{x}
			g, _, _ := q.next()
			switch g {
			case 1, 2:
				return 'n'
			case 3:
				return 'w'
			case 4:
				return 'r'
			}
		}
	}
	return '?'
}

// process blobs whose header starts in [a,b)
func scan(a, b, size int64, fn func([]byte) bool) {
	end := b + (34 << 20)
	if end > size {
		end = size
	}
	// read the chunk, plus a small tail; extend as needed
	tail := b + (1 << 19)
	if tail > size {
		tail = size
	}
	buf := get(a, tail)
	ext := func(n int64) bool {
		if n <= int64(len(buf)) {
			return true
		}
		if a+n > size {
			return false
		}
		buf = append(buf, get(a+int64(len(buf)), a+n)...)
		return true
	}
	pos := int64(0)
	if a > 0 {
		for {
			i := bytes.Index(buf[pos:], []byte("\x0a\x07OSMData"))
			if i < 0 {
				return
			}
			c := pos + int64(i) - 4
			if c >= 0 {
				l := binary.BigEndian.Uint32(buf[c:])
				if l < 64 {
					pos = c
					break
				}
			}
			pos += int64(i) + 1
		}
	}
	for a+pos < b && a+pos < size {
		if !ext(pos + 4) {
			return
		}
		hl := int64(binary.BigEndian.Uint32(buf[pos:]))
		if hl > 64<<10 {
			panic("bad header")
		}
		ext(pos + 4 + hl)
		p := pb{buf[pos+4 : pos+4+hl]}
		var ty string
		var ds int64
		for len(p.b) > 0 {
			f, d, u := p.next()
			if f == 1 {
				ty = string(d)
			}
			if f == 3 {
				ds = int64(u)
			}
		}
		s := pos + 4 + hl
		if !ext(s + ds) {
			panic("eof")
		}
		if ty == "OSMData" {
			if !fn(inflate(buf[s : s+ds])) {
				return
			}
		}
		pos = s + ds
	}
}

func firstKind(off, size int64) byte {
	var k byte = 'r'
	e := off + (4 << 20)
	if e > size {
		e = size
	}
	scan(off, e, size, func(d []byte) bool { k = kind(d); return false })
	return k
}

func run(from, to, size int64, w int, h *handler) {
	jobs := make(chan int64)
	var wg sync.WaitGroup
	for i := 0; i < w; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for a := range jobs {
				b := a + chunk
				if b > to {
					b = to
				}
				scan(a, b, size, func(d []byte) bool { h.block(d); return true })
			}
		}()
	}
	t := time.Now()
	n := 0
	for a := from; a < to; a += chunk {
		jobs <- a
		n++
		if n%100 == 0 {
			fmt.Fprintf(os.Stderr, "%.1f/%.1f GB found=%d coords=%d %.0fs\n", float64(a-from)/1e9, float64(to-from)/1e9, len(h.out), len(h.coords), time.Since(t).Seconds())
		}
	}
	close(jobs)
	wg.Wait()
}

func main() {
	flag.StringVar(&url, "url", "", "")
	out := flag.String("out", "out.jsonl", "")
	w := flag.Int("w", 12, "")
	flag.Parse()
	r, err := http.Head(url)
	if err != nil {
		panic(err)
	}
	size := r.ContentLength
	bs := func(k byte) int64 { // first offset whose next blob kind >= k
		ord := map[byte]int{'n': 0, 'w': 1, 'r': 2}
		lo, hi := int64(0), size
		for hi-lo > 1<<20 {
			m := (lo + hi) / 2
			if ord[firstKind(m, size)] >= ord[k] {
				hi = m
			} else {
				lo = m
			}
		}
		return lo
	}
	ws, rs := bs('w'), bs('r')
	fmt.Fprintf(os.Stderr, "size %d ways@%d rels@%d\n", size, ws, rs)
	hw := &handler{ways: true, coords: map[int64][2]float64{}}
	run(ws-(2<<20), rs+(8<<20), size, *w, hw)
	need := map[int64]bool{}
	for _, o := range hw.out {
		for _, r := range o.Refs {
			need[r] = true
		}
	}
	fmt.Fprintf(os.Stderr, "ways %d need nodes %d\n", len(hw.out), len(need))
	hn := &handler{needNodes: need, coords: map[int64][2]float64{}}
	run(0, ws+(8<<20), size, *w, hn)
	f, _ := os.Create(*out)
	e := json.NewEncoder(f)
	seen := map[string]bool{}
	nn, nw, miss := 0, 0, 0
	for _, o := range hn.out {
		k := fmt.Sprint("n", o.ID)
		if !seen[k] {
			seen[k] = true
			e.Encode(o)
			nn++
		}
	}
	for _, o := range hw.out {
		k := fmt.Sprint("w", o.ID)
		if seen[k] {
			continue
		}
		seen[k] = true
		mla, xla, mlo, xlo := 99.0, -99.0, 999.0, -999.0
		c := 0
		for _, r := range o.Refs {
			if p, ok := hn.coords[r]; ok {
				c++
				mla, xla, mlo, xlo = min(mla, p[0]), max(xla, p[0]), min(mlo, p[1]), max(xlo, p[1])
			}
		}
		if c == 0 {
			miss++
			continue
		}
		o.Lat, o.Lon = (mla+xla)/2, (mlo+xlo)/2
		if o.Lat < box.s || o.Lat > box.n || o.Lon < box.w || o.Lon > box.e {
			continue
		}
		o.Refs = nil
		e.Encode(o)
		nw++
	}
	f.Close()
	fmt.Fprintf(os.Stderr, "DONE nodes=%d ways=%d missing=%d\n", nn, nw, miss)
}
