"""Add a login check to the three SPA locations of the existing Wealth vhost."""
from pathlib import Path
import re
import sys
p=Path(sys.argv[1])
s=p.read_text()
if "# wealth-owner-login" not in s:
    if 'wealth.nighttech.ru' not in s:
        raise SystemExit("Unexpected vhost")
    for pattern in [r'location\s+/\s*\{',r'location\s+=\s+/index\.html\s*\{',r'location\s+/assets/\s*\{']:
        def guard(m):
            return m.group()+"\n        auth_request /_wealth_login_check;\n        error_page 401 403 = @wealth_login;"
        s,count=re.subn(pattern,guard,s,count=1)
        if not count and pattern==r'location\s+/\s*\{':
            raise SystemExit("Cannot find SPA location")
    pos=s.index('auth_request /_wealth_login_check;')
    pos=s.rfind('location',0,pos)
    s=s[:pos]+"""# wealth-owner-login
    location @wealth_login { return 303 /api/v1/session/login; }
    location = /_wealth_login_check {
        internal;
        proxy_pass http://127.0.0.1:81/api/v1/session/check;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
    }

    """+s[pos:]
    p.write_text(s)
