package storage

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var (
	cosBucketPattern     = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*-[0-9]+$`)
	cosRegionPattern     = regexp.MustCompile(`^[a-z][a-z0-9]*(-[a-z0-9]+)+$`)
	cosInternalNetwork   = netip.MustParsePrefix("169.254.0.0/24")
	cosInternalTransport = &http.Transport{
		DialContext:           dialCOSInternal,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          64,
		MaxIdleConnsPerHost:   16,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   15 * time.Second,
		ExpectContinueTimeout: time.Second,
	}
)

// 内网请求只使用桶的官方 HTTPS 主机，不接受来自 Endpoint 的地址、端口或路径。
func COSInternalURL(setting Settings) (*url.URL, error) {
	if setting.Provider != tencentCOSProvider || len(setting.Bucket) > 63 || !cosBucketPattern.MatchString(setting.Bucket) {
		return nil, errors.New("COS 内网传输需要完整的 Bucket（含 APPID）")
	}
	if len(setting.Region) > 63 || !cosRegionPattern.MatchString(setting.Region) {
		return nil, errors.New("COS 内网传输需要正确的地域，例如 ap-shanghai")
	}
	return &url.URL{Scheme: "https", Host: setting.Bucket + ".cos." + setting.Region + ".myqcloud.com"}, nil
}

func dialCOSInternal(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	bucket, region, ok := strings.Cut(strings.TrimSuffix(host, ".myqcloud.com"), ".cos.")
	if err != nil || port != "443" || !ok || !strings.HasSuffix(host, ".myqcloud.com") ||
		!cosBucketPattern.MatchString(bucket) || !cosRegionPattern.MatchString(region) {
		return nil, errors.New("COS 内网连接地址无效")
	}
	ip, err := resolveCOSInternal(ctx, host)
	if err != nil {
		return nil, err
	}
	// 直接拨已校验的 IP，TLS 仍用桶域名验签。专用 Transport 不继承环境代理。
	dialer := net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}
	return dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
}

func resolveCOSInternal(ctx context.Context, host string) (netip.Addr, error) {
	// 直接查腾讯云 VPC DNS，避免系统缓存把自定义域名的公网 CNAME 结果复用于桶域名。
	for _, server := range []string{"183.60.83.19:53", "183.60.82.98:53"} {
		resolver := net.Resolver{PreferGo: true, Dial: func(c context.Context, network, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(c, network, server)
		}}
		queryCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		ips, err := resolver.LookupNetIP(queryCtx, "ip4", host+".")
		cancel()
		if ctx.Err() != nil {
			return netip.Addr{}, ctx.Err()
		}
		if err == nil && len(ips) > 0 {
			return selectCOSInternalIP(ips)
		}
	}
	return netip.Addr{}, errors.New("腾讯云内网 DNS 查询失败，请检查服务器的 VPC 网络")
}

func selectCOSInternalIP(ips []netip.Addr) (netip.Addr, error) {
	for _, ip := range ips {
		if !cosInternalNetwork.Contains(ip) || ip.As4()[3] == 0 || ip.As4()[3] == 255 {
			return netip.Addr{}, errors.New("未解析到同地域 COS 内网地址，已阻止连接")
		}
	}
	if len(ips) == 0 {
		return netip.Addr{}, errors.New("没有可用的 COS 内网地址")
	}
	return ips[0], nil
}
