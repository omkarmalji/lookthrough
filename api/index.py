from base64 import b64decode
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from io import BytesIO
from threading import Lock

import casparser
from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
MAX_BYTES = 5 * 1024 * 1024
PDF_LOCK = Lock()


def amount(value):
    if value is None:
        return None
    try:
        number = Decimal(str(value))
        return number if number.is_finite() else None
    except InvalidOperation:
        return None


def iso(value):
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        for pattern in ("%Y-%m-%d", "%d-%b-%Y"):
            try:
                return datetime.strptime(value, pattern).date().isoformat()
            except ValueError:
                continue
    return None


def row(name, isin, amfi, qty, value, avg_cost, as_of):
    qty, value, avg_cost = amount(qty), amount(value), amount(avg_cost)
    if not (name or isin or amfi) or qty is None or qty <= 0 or value is None or value < 0:
        return None
    return {
        "name": name or None, "isin": isin or None, "amfi": amfi or None,
        "quantity": str(qty), "value": str(value),
        "avgCost": str(avg_cost) if avg_cost is not None and avg_cost >= 0 else None,
        "asOf": iso(as_of),
    }


def positions(data):
    rows = []
    statement_date = data.get("statement_period", {}).get("to")
    for folio in data.get("folios", []):
        for item in folio.get("schemes", []):
            valuation = item.get("valuation") or {}
            total_cost, qty = amount(valuation.get("cost")), amount(item.get("close"))
            avg_cost = total_cost / qty if total_cost is not None and qty and qty > 0 else None
            rows.append(row(item.get("scheme"), item.get("isin"), item.get("amfi"), qty,
                            valuation.get("value"), avg_cost, valuation.get("date") or statement_date))
    for account in data.get("accounts", []):
        for key, quantity in (("equities", "num_shares"), ("mutual_funds", "balance"), ("bonds", "num_bonds")):
            for item in account.get(key, []):
                rows.append(row(item.get("name"), item.get("isin"), item.get("amfi"), item.get(quantity),
                                item.get("value"), item.get("avg_cost"), statement_date))
    return [item for item in rows if item is not None]


def parse(data, password):
    with PDF_LOCK, BytesIO(data) as pdf:
        result = casparser.read_cas_pdf(pdf, password)
    payload = result.model_dump()
    return {"rows": positions(payload), "reviewWarning": bool(payload.get("parse_warnings"))}


@app.get("/api/py/health")
def health():
    return {"status": "ready"}


@app.post("/api/py/cas/parse")
async def parse_cas(request: Request):
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(status_code=415, detail="Expected a PDF")
    encoded_password = request.headers.get("x-cas-password", "")
    if len(encoded_password) > 700:
        raise HTTPException(status_code=422, detail="Invalid password")
    try:
        password = b64decode(encoded_password, validate=True).decode("utf-8")
    except (ValueError, UnicodeError):
        raise HTTPException(status_code=422, detail="Invalid password") from None

    buffer = bytearray()
    async for chunk in request.stream():
        if len(buffer) + len(chunk) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="PDF exceeds 5 MB")
        buffer.extend(chunk)
    if not buffer.startswith(b"%PDF-"):
        raise HTTPException(status_code=422, detail="Invalid PDF")
    try:
        return await run_in_threadpool(parse, buffer, password)
    except Exception:
        # Parser errors can contain sensitive statement text.
        raise HTTPException(status_code=422, detail="Unable to parse PDF") from None
