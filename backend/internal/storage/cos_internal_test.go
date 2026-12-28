package storage

import (
	"bytes"
	"context"
	"hash/crc64"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestCOSInternalRouteBoundary(t *testing.T) {
	good := netip.MustParseAddr("169.254.0.47")
	if ip, err := selectCOSInternalIP([]netip.Addr{good}); err != nil || ip != good {
		t.Fatalf("valid gateway %v %v", ip, err)
	}
	if _, err := selectCOSInternalIP(nil); err == nil {
		t.Fatal("empty resolution accepted")
	}
	for _, raw := range []string{"127.0.0.1", "169.254.169.254", "169.254.0.0", "169.254.0.255", "10.1.2.3", "1.1.1.1", "::1", "::ffff:169.254.0.47"} {
		if _, err := selectCOSInternalIP([]netip.Addr{good, netip.MustParseAddr(raw)}); err == nil {
			t.Fatalf("accepted mixed resolution including %s", raw)
		}
	}
	for _, host := range []string{"other.example:443", "sample-123.cos.ap-shanghai.myqcloud.com:80", "169.254.0.47:443", "sample-123.cos.ap-shanghai.myqcloud.com.example:443"} {
		if _, err := dialCOSInternal(t.Context(), "tcp", host); err == nil {
			t.Fatalf("accepted %s", host)
		}
	}
	for _, bad := range []Settings{
		{Provider: "s3", Bucket: "test-123", Region: "ap-shanghai"},
		{Provider: "tencent", Bucket: "bad.example-123", Region: "ap-shanghai"},
		{Provider: "tencent", Bucket: "test-123", Region: "ap-shanghai:443/path"},
		{Provider: "tencent", Bucket: "test-123"},
	} {
		if _, err := COSInternalURL(bad); err == nil {
			t.Fatal("invalid COS location accepted")
		}
	}
	if cosInternalTransport.Proxy != nil {
		t.Fatal("internal route inherited proxy")
	}
}

func TestCOSInternalTransferAndPublicSignature(t *testing.T) {
	const official = "test-1234567890.cos.ap-shanghai.myqcloud.com"
	const public = "files.example.com"
	setting := Settings{Provider: "tencent", Region: "ap-shanghai", Bucket: "test-1234567890", Endpoint: "https://" + public, AccessKeyID: "test", AccessKeySecret: "test", COSInternal: true}
	var methods []string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		methods = append(methods, r.Method)
		if r.Host != official || r.URL.Path != "/img.png" || r.Header.Get("Authorization") == "" {
			t.Errorf("invalid target or signature %s %s", r.Host, r.URL.Path)
		}
		switch r.Method {
		case "PUT":
			data, _ := io.ReadAll(r.Body)
			w.Header().Set("x-cos-hash-crc64ecma", strconv.FormatUint(crc64.Checksum(data, crc64.MakeTable(crc64.ECMA)), 10))
			w.Header().Set("ETag", `"test"`)
		case "GET":
			if r.Header.Get("Range") != "bytes=0-3" {
				t.Error("range missing")
			}
			w.Header().Set("Content-Range", "bytes 0-3/6")
			w.WriteHeader(http.StatusPartialContent)
			_, _ = io.WriteString(w, "imag")
		case "DELETE":
			w.WriteHeader(http.StatusNoContent)
		}
	}))
	defer server.Close()
	original := cosInternalTransport
	transport := server.Client().Transport.(*http.Transport).Clone()
	transport.TLSClientConfig.ServerName = "example.com"
	transport.Proxy = nil
	transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		if addr != official+":443" {
			t.Errorf("unexpected dial %s", addr)
		}
		return (&net.Dialer{}).DialContext(ctx, network, server.Listener.Addr().String())
	}
	cosInternalTransport = transport
	defer func() { transport.CloseIdleConnections(); cosInternalTransport = original }()
	if _, err := PutOSSObject(setting, "img.png", "image/png", 6, bytes.NewBufferString("images")); err != nil {
		t.Fatal(err)
	}
	stream, err := GetOriginObjectRange(setting, "img.png", "bytes=0-3")
	if err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(stream.Body)
	stream.Body.Close()
	if err != nil || string(data) != "imag" || stream.StatusCode != 206 {
		t.Fatal("bad range result")
	}
	if err := DeleteTencentCOSObject(setting, "img.png"); err != nil {
		t.Fatal(err)
	}
	if strings.Join(methods, ",") != "PUT,GET,DELETE" {
		t.Fatalf("%v", methods)
	}
	raw, err := SignedOriginObjectURL(setting, "img.png", time.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host != public || u.Query().Get("q-signature") == "" {
		t.Fatal("public signature used the wrong domain")
	}
	setting.COSInternal = false
	client, err := NewCOSClient(setting, time.Minute)
	if err != nil || client.BaseURL.BucketURL.Host != public {
		t.Fatal("switch off did not restore public transport")
	}
}
