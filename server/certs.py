# -*- coding: utf-8 -*-
"""Auto-generated local CA + server certificate for HTTPS.

The browser camera API (getUserMedia) only works in a secure context, so the
phone has to open the app over https://<PC-address>:8787.  We generate a tiny
local CA (wenhe-ca.crt, 10 years) and a server certificate signed by it with
the current Tailscale address (100.x IP + MagicDNS name) and LAN IPs in its
SAN list.  Install ``wenhe-ca.crt`` once on the phone (Settings -> Security ->
Install CA certificate) and both Chrome and the Capacitor shell trust the
server without warnings.

Phone and PC are usually NOT on the same LAN (PC sits on the campus network,
phone on cellular), so the canonical address is the PC's Tailscale IP — see
``server/netinfo.py``.  Tailscale encrypts the transport with WireGuard, but
the app is still served over HTTPS with this local CA so that the WebView /
browser expose ``getUserMedia``.
"""
from __future__ import annotations

import datetime
import ipaddress
import os

from . import netinfo

CERTS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "certs")
CA_CERT = os.path.join(CERTS_DIR, "wenhe-ca.crt")
CA_KEY = os.path.join(CERTS_DIR, "wenhe-ca.key")
SRV_CERT = os.path.join(CERTS_DIR, "server.crt")
SRV_KEY = os.path.join(CERTS_DIR, "server.key")
SAN_FILE = os.path.join(CERTS_DIR, "san.txt")


def lan_ips() -> list[str]:
    """All usable IPv4 addresses, Tailscale IP first (kept for compatibility)."""
    return netinfo.all_ips()


def _san_list() -> list[str]:
    """SAN entries: localhost + Tailscale IP/MagicDNS + remaining LAN IPs."""
    names = ["localhost"]
    ts = netinfo.tailscale_info()
    dns = ts.get("dns_name")
    if dns:
        names.append(dns)
    ips = ["127.0.0.1", "::1"] + netinfo.all_ips()
    return names + ips


def _is_tailscale_san(entry: str) -> bool:
    if netinfo.is_tailscale_ip(entry):
        return True
    return entry.endswith(".ts.net")


def ensure_certs(force: bool = False) -> tuple[str, str, str]:
    """Generate certs if missing, expired or addresses changed. Returns paths."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

    os.makedirs(CERTS_DIR, exist_ok=True)
    want = _san_list()
    # If Tailscale is temporarily down at startup, keep previously issued
    # Tailscale SAN entries so the certificate does not churn on every restart.
    if os.path.exists(SAN_FILE):
        try:
            prev = [x.strip() for x in open(SAN_FILE, encoding="utf-8").read().split(",") if x.strip()]
            for entry in prev:
                if _is_tailscale_san(entry) and entry not in want:
                    want.append(entry)
        except Exception:
            pass
    want_line = ",".join(want)
    if (not force and os.path.exists(CA_CERT) and os.path.exists(SRV_CERT)
            and os.path.exists(SRV_KEY) and os.path.exists(SAN_FILE)):
        try:
            old = open(SAN_FILE, encoding="utf-8").read().strip()
            cert = x509.load_pem_x509_certificate(open(SRV_CERT, "rb").read())
            if old == want_line and cert.not_valid_after_utc > datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=5):
                return SRV_CERT, SRV_KEY, CA_CERT
        except Exception:
            pass

    now = datetime.datetime.now(datetime.timezone.utc)
    # ---- CA ----
    if not os.path.exists(CA_KEY) or not os.path.exists(CA_CERT):
        ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        ca_name = x509.Name([
            x509.NameAttribute(NameOID.COMMON_NAME, "WenHe Local CA"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "WenHe Home Coach"),
        ])
        ca_cert = (x509.CertificateBuilder()
                   .subject_name(ca_name).issuer_name(ca_name)
                   .public_key(ca_key.public_key())
                   .serial_number(x509.random_serial_number())
                   .not_valid_before(now - datetime.timedelta(days=1))
                   .not_valid_after(now + datetime.timedelta(days=3650))
                   .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
                   .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=False,
                                                key_encipherment=False, data_encipherment=False,
                                                key_agreement=False, key_cert_sign=True,
                                                crl_sign=True, encipher_only=False, decipher_only=False),
                                  critical=True)
                   .sign(ca_key, hashes.SHA256()))
        with open(CA_KEY, "wb") as f:
            f.write(ca_key.private_bytes(serialization.Encoding.PEM,
                                         serialization.PrivateFormat.TraditionalOpenSSL,
                                         serialization.NoEncryption()))
        with open(CA_CERT, "wb") as f:
            f.write(ca_cert.public_bytes(serialization.Encoding.PEM))
    else:
        ca_key = serialization.load_pem_private_key(open(CA_KEY, "rb").read(), password=None)
        ca_cert = x509.load_pem_x509_certificate(open(CA_CERT, "rb").read())

    # ---- server cert ----
    srv_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    srv_name = x509.Name([
        x509.NameAttribute(NameOID.COMMON_NAME, "WenHe Local Server"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "WenHe Home Coach"),
    ])
    sans = []
    for n in want:
        try:
            sans.append(x509.IPAddress(ipaddress.ip_address(n)))
        except ValueError:
            sans.append(x509.DNSName(n))
    srv_cert = (x509.CertificateBuilder()
                .subject_name(srv_name).issuer_name(ca_cert.subject)
                .public_key(srv_key.public_key())
                .serial_number(x509.random_serial_number())
                .not_valid_before(now - datetime.timedelta(days=1))
                .not_valid_after(now + datetime.timedelta(days=820))
                .add_extension(x509.SubjectAlternativeName(sans), critical=False)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
                .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
                .sign(ca_key, hashes.SHA256()))
    with open(SRV_KEY, "wb") as f:
        f.write(srv_key.private_bytes(serialization.Encoding.PEM,
                                      serialization.PrivateFormat.TraditionalOpenSSL,
                                      serialization.NoEncryption()))
    with open(SRV_CERT, "wb") as f:
        f.write(srv_cert.public_bytes(serialization.Encoding.PEM))
    with open(SAN_FILE, "w", encoding="utf-8") as f:
        f.write(want_line)
    return SRV_CERT, SRV_KEY, CA_CERT


if __name__ == "__main__":
    c, k, ca = ensure_certs(force=True)
    print("server cert:", c)
    print("server key :", k)
    print("CA cert    :", ca)
    print("Tailscale  :", netinfo.tailscale_info())
    print("SAN        :", _san_list())
