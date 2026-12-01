sub init()
    m.top.functionName = "fetchBoard"
end sub

sub fetchBoard()
    url = m.top.requestUrl
    if url = invalid or url = ""
        m.top.result = { ok: false, error: "No server URL configured.", data: invalid }
        return
    end if

    xfer = CreateObject("roUrlTransfer")
    port = CreateObject("roMessagePort")
    xfer.SetMessagePort(port)
    xfer.SetUrl(url)
    xfer.EnableEncodings(true)
    xfer.RetainBodyOnError(true)
    xfer.AddHeader("Accept", "application/json")
    xfer.AddHeader("Cache-Control", "no-cache")

    if Left(url, 8) = "https://"
        xfer.SetCertificatesFile("common:/certs/ca-bundle.crt")
        xfer.InitClientCertificates()
    end if

    if not xfer.AsyncGetToString()
        m.top.result = { ok: false, error: "Could not start request to " + url, data: invalid }
        return
    end if

    msg = wait(6000, port)
    if type(msg) = "roUrlEvent"
        code = msg.GetResponseCode()
        body = msg.GetString()
        if code >= 200 and code < 300
            parsed = ParseJson(body)
            if parsed <> invalid
                m.top.result = { ok: true, error: "", data: parsed }
                return
            else
                m.top.result = { ok: false, error: "Invalid JSON from server", data: invalid }
                return
            end if
        else
            errText = "HTTP " + Str(code).Trim()
            if code < 0
                errText = "Cannot reach server (" + msg.GetFailureReason() + ")"
            end if
            m.top.result = { ok: false, error: errText, data: invalid }
            return
        end if
    else
        xfer.AsyncCancel()
        m.top.result = { ok: false, error: "Connection timed out", data: invalid }
    end if
end sub
