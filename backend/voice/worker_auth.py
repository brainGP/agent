import hmac

def authorized(header, token):
    return bool(token) and hmac.compare_digest((header or '').encode('utf-8'), ('Bearer ' + token).encode('utf-8'))
