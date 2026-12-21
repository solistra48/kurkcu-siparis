//go:build !windows

package main

// Yalnız deneme için: Windows dışında koruma yok
func koru(d []byte) ([]byte, error) { return d, nil }
func ac(d []byte) ([]byte, error)   { return d, nil }
func otomatikBaslat(bool) error     { return nil }
func tarayiciAc(string)             {}
func eskiyiKapat()                  {}
