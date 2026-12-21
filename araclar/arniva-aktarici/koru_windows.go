package main

import (
	"errors"
	"os"
	"os/exec"
	"strconv"
	"syscall"
	"unsafe"
)

// Şifre Windows'un kendi korumasıyla (DPAPI) saklanır: yalnız bu bilgisayarda, bu Windows kullanıcısı açabilir.
var (
	crypt32   = syscall.NewLazyDLL("crypt32.dll")
	kernel32  = syscall.NewLazyDLL("kernel32.dll")
	koruP     = crypt32.NewProc("CryptProtectData")
	acP       = crypt32.NewProc("CryptUnprotectData")
	localFree = kernel32.NewProc("LocalFree")
)

type blob struct {
	n uint32
	p *byte
}

func dpapi(p *syscall.LazyProc, d []byte) ([]byte, error) {
	if len(d) == 0 {
		return nil, nil
	}
	in, out := blob{uint32(len(d)), &d[0]}, blob{}
	r, _, _ := p.Call(uintptr(unsafe.Pointer(&in)), 0, 0, 0, 0, 1, uintptr(unsafe.Pointer(&out)))
	if r == 0 {
		return nil, errors.New("Windows şifre koruması çalışmadı")
	}
	defer localFree.Call(uintptr(unsafe.Pointer(out.p)))
	return append([]byte(nil), unsafe.Slice(out.p, out.n)...), nil
}
func koru(d []byte) ([]byte, error) { return dpapi(koruP, d) }
func ac(d []byte) ([]byte, error)   { return dpapi(acP, d) }

func gizli(c *exec.Cmd) *exec.Cmd {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c
}

const runAnahtar = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`

func otomatikBaslat(ac bool) error {
	if !ac {
		gizli(exec.Command("reg", "delete", runAnahtar, "/v", "KurkcuArniva", "/f")).Run()
		return nil
	}
	e, err := os.Executable()
	if err != nil {
		return err
	}
	return gizli(exec.Command("reg", "add", runAnahtar, "/v", "KurkcuArniva", "/t", "REG_SZ", "/d", `"`+e+`" -sessiz`, "/f")).Run()
}
func tarayiciAc(u string) { gizli(exec.Command("rundll32", "url.dll,FileProtocolHandler", u)).Start() }

func eskiyiKapat() {
	gizli(exec.Command("taskkill", "/F", "/FI", "IMAGENAME eq ArnivaAktarici*", "/FI", "PID ne "+strconv.Itoa(os.Getpid()))).Run()
}
