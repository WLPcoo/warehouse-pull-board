sub init()
    m.top.backgroundColor = "0x020617FF"

    ' Registry for per-TV persistence (remembers department & server URL across reboots)
    m.reg = CreateObject("roRegistrySection", "WarehousePullBoard")
    m.serverUrl = loadSetting("serverUrl", GetDefaultServerUrl())
    m.department = loadSetting("department", "all")
    m.rotateMode = (loadSetting("rotateMode", "false") = "true")

    m.rotateOrder = ["audio", "lighting", "video", "staging-rigging", "power-cable", "backline", "trucking"]
    m.rotateIndex = 0
    m.pageIndex = 0
    m.paused = false
    m.focusedPullId = ""
    m.pullFocusIds = []
    m.boardData = invalid
    m.fetchTask = invalid

    ' Node references
    m.headerAccent = m.top.findNode("headerAccent")
    m.warehouseLabel = m.top.findNode("warehouseLabel")
    m.boardTitleLabel = m.top.findNode("boardTitleLabel")
    m.overdueBox = m.top.findNode("overdueBox")
    m.kpiOverdue = m.top.findNode("kpiOverdue")
    m.kpiToPull = m.top.findNode("kpiToPull")
    m.kpiPulling = m.top.findNode("kpiPulling")
    m.kpiPrepped = m.top.findNode("kpiPrepped")
    m.clockTimeLabel = m.top.findNode("clockTimeLabel")
    m.clockDateLabel = m.top.findNode("clockDateLabel")
    m.alertBar = m.top.findNode("alertBar")
    m.alertBadgeLabel = m.top.findNode("alertBadgeLabel")
    m.alertTicker = m.top.findNode("alertTicker")
    m.lastAlertText = ""
    m.qrGroup = m.top.findNode("qrGroup")
    m.qrPoster = m.top.findNode("qrPoster")
    m.lastQrUrl = ""
    m.emptyStateGroup = m.top.findNode("emptyStateGroup")
    m.emptyTitleLabel = m.top.findNode("emptyTitleLabel")
    m.emptyBodyLabel = m.top.findNode("emptyBodyLabel")
    m.statusDot = m.top.findNode("statusDot")
    m.footerLeftLabel = m.top.findNode("footerLeftLabel")
    m.footerCenterLabel = m.top.findNode("footerCenterLabel")
    m.footerRightLabel = m.top.findNode("footerRightLabel")

    m.cards = [
        m.top.findNode("card0"),
        m.top.findNode("card1"),
        m.top.findNode("card2"),
        m.top.findNode("card3"),
        m.top.findNode("card4"),
        m.top.findNode("card5")
    ]

    ' Department Picker Overlay
    m.deptOverlay = m.top.findNode("deptOverlay")
    m.deptListHost = m.top.findNode("deptListHost")
    m.deptList = invalid
    m.deptOptions = [
        { id: "all", rotate: false, label: "All Warehouse (Overview Grid)" },
        { id: "all", rotate: true, label: "All Warehouse (Auto-Rotate Depts)" },
        { id: "audio", rotate: false, label: "Audio Department" },
        { id: "lighting", rotate: false, label: "Lighting Department" },
        { id: "video", rotate: false, label: "Video Department" },
        { id: "staging-rigging", rotate: false, label: "Staging / Rigging Department" },
        { id: "power-cable", rotate: false, label: "Power / Cable Department" },
        { id: "backline", rotate: false, label: "Backline Department" },
        { id: "trucking", rotate: false, label: "Trucking Department" }
    ]

    ' Full-Screen Pull Focus Overlay (Up / Down on Roku remote)
    m.pullFocusOverlay = m.top.findNode("pullFocusOverlay")
    m.pullFocusListHost = m.top.findNode("pullFocusListHost")
    m.pullFocusList = invalid

    ' Timers
    m.pollTimer = m.top.findNode("pollTimer")
    m.pollTimer.observeField("fire", "onPollTimer")
    m.pollTimer.control = "start"

    m.pageTimer = m.top.findNode("pageTimer")
    m.pageTimer.observeField("fire", "onPageTimer")
    m.pageTimer.control = "start"

    m.top.setFocus(true)
    fetchBoardNow()
end sub

function loadSetting(key as String, fallback as String) as String
    if m.reg.Exists(key)
        val = m.reg.Read(key)
        if val <> invalid and val <> "" then return val
    end if
    return fallback
end function

sub saveSetting(key as String, value as String)
    m.reg.Write(key, value)
    m.reg.Flush()
end sub

function getActiveDepartmentQuery() as String
    if m.rotateMode
        return m.rotateOrder[m.rotateIndex mod m.rotateOrder.Count()]
    end if
    return m.department
end function

sub fetchBoardNow()
    base = m.serverUrl.Trim()
    while Right(base, 1) = "/"
        base = Left(base, Len(base) - 1)
    end while

    deptQuery = getActiveDepartmentQuery()
    url = base + "/api/roku/board?department=" + deptQuery

    if m.fetchTask <> invalid
        m.fetchTask.control = "STOP"
        m.fetchTask.unobserveField("result")
    end if

    m.fetchTask = CreateObject("roSGNode", "FetchPullsTask")
    m.fetchTask.requestUrl = url
    m.fetchTask.observeField("result", "onFetchResult")
    m.fetchTask.control = "RUN"
end sub

sub onPollTimer()
    fetchBoardNow()
end sub

sub onPageTimer()
    if m.paused or m.focusedPullId <> "" or m.deptOverlay.visible or m.pullFocusOverlay.visible or m.top.dialog <> invalid then return
    if m.boardData = invalid then return

    pulls = m.boardData.pulls
    if pulls = invalid then pulls = []
    totalPages = Int((pulls.Count() + 5) / 6)
    if totalPages < 1 then totalPages = 1

    if totalPages > 1 and (m.pageIndex + 1) < totalPages
        m.pageIndex = m.pageIndex + 1
        renderBoard()
    else if m.rotateMode
        m.pageIndex = 0
        m.rotateIndex = (m.rotateIndex + 1) mod m.rotateOrder.Count()
        fetchBoardNow()
    else
        m.pageIndex = 0
        renderBoard()
    end if
end sub

sub onFetchResult()
    res = m.fetchTask.result
    if res = invalid then return

    if res.ok = true and res.data <> invalid
        m.boardData = res.data
        m.statusDot.color = "0x10B981FF"

        if m.boardData.pageIntervalSeconds <> invalid and m.boardData.pageIntervalSeconds >= 5
            if m.rotateMode and m.boardData.rotateIntervalSeconds <> invalid and m.boardData.rotateIntervalSeconds >= 5
                m.pageTimer.duration = m.boardData.rotateIntervalSeconds
            else
                m.pageTimer.duration = m.boardData.pageIntervalSeconds
            end if
        end if

        renderBoard()
    else
        m.statusDot.color = "0xF43F5EFF"
        errMsg = "Unable to connect"
        if res.error <> invalid and res.error <> "" then errMsg = res.error
        m.footerLeftLabel.text = "OFFLINE: " + errMsg + " (" + m.serverUrl + ")"

        if m.boardData = invalid
            hideAllCards()
            m.emptyStateGroup.visible = true
            m.emptyTitleLabel.text = "Cannot Connect to Pull Board Server"
            m.emptyBodyLabel.text = "Trying: " + m.serverUrl + Chr(10) + "Error: " + errMsg + Chr(10) + "Make sure your Pull Board PC is running (npm start) on the same Wi-Fi, or press * (Options) to update the Server URL."
        end if
    end if
end sub

sub hideAllCards()
    for each c in m.cards
        c.visible = false
    end for
end sub

sub renderBoard()
    d = m.boardData
    if d = invalid then return

    if d.accentColor <> invalid then m.headerAccent.color = d.accentColor
    if d.warehouseName <> invalid
        if m.rotateMode
            m.warehouseLabel.text = d.warehouseName + "  •  AUTO-ROTATING DEPARTMENTS"
        else
            m.warehouseLabel.text = d.warehouseName
        end if
    end if
    if d.departmentName <> invalid then m.boardTitleLabel.text = d.departmentName
    if d.clockTime <> invalid then m.clockTimeLabel.text = d.clockTime
    if d.clockDate <> invalid then m.clockDateLabel.text = d.clockDate

    ' Update scannable department QR code when department or server URL changes
    if d.qrImageUrl <> invalid and d.qrImageUrl <> ""
        m.qrGroup.visible = true
        if m.lastQrUrl <> d.qrImageUrl
            m.lastQrUrl = d.qrImageUrl
            m.qrPoster.uri = d.qrImageUrl
        end if
    else
        m.qrGroup.visible = false
    end if

    counts = d.counts
    if counts <> invalid
        if counts.overdue <> invalid and counts.overdue > 0
            m.overdueBox.visible = true
            m.kpiOverdue.text = Str(counts.overdue).Trim()
        else
            m.overdueBox.visible = false
        end if
        m.kpiToPull.text = Str(counts.toPull).Trim()
        m.kpiPulling.text = Str(counts.pulling).Trim()
        m.kpiPrepped.text = Str(counts.prepped).Trim()
    end if

    pulls = d.pulls
    if pulls = invalid then pulls = []

    ' Check if user focused a specific pull sheet full-screen
    focusedPull = invalid
    if m.focusedPullId <> ""
        for each p in pulls
            if p.id = m.focusedPullId
                focusedPull = p
                exit for
            end if
        end for
        if focusedPull = invalid
            m.focusedPullId = ""
        end if
    end if

    ' Show/hide Shortage Notification Bar cleanly & shift cards slightly when active
    hasAlerts = (d.alertCount <> invalid and d.alertCount > 0 and d.alertTickerText <> invalid and d.alertTickerText <> "")
    if hasAlerts
        m.alertBar.visible = true
        if d.alertCount = 1
            m.alertBadgeLabel.text = "SHORTAGE / ALERT"
        else
            m.alertBadgeLabel.text = Str(d.alertCount).Trim() + " SHORTAGES / ALERTS"
        end if
        if m.lastAlertText <> d.alertTickerText
            m.lastAlertText = d.alertTickerText
            m.alertTicker.text = d.alertTickerText
        end if
    else
        m.alertBar.visible = false
        m.lastAlertText = ""
    end if

    gridTopY = 156
    tallH = 782
    rowH = 380
    row2Y = 558
    if hasAlerts
        gridTopY = 204
        tallH = 734
        rowH = 356
        row2Y = 582
    end if

    if pulls.Count() = 0
        hideAllCards()
        m.emptyStateGroup.visible = true
        m.emptyTitleLabel.text = "All Clear — No Active Pulls"
        m.emptyBodyLabel.text = "No open pull sheets for " + d.departmentName + "." + Chr(10) + "Add pulls from the Floor Manager or paste from Google Keep and they will appear here automatically."
        m.footerCenterLabel.text = "0 Active Pulls"
        m.footerRightLabel.text = "[OK] Dept   [^ v] Focus Pull   [< >] Page   [*] Server"
    else if focusedPull <> invalid
        m.emptyStateGroup.visible = false
        showDept = (d.showDepartmentBadge = true)
        m.cards[0].translation = [48, gridTopY]
        m.cards[0].cardWidth = 1824
        m.cards[0].cardHeight = tallH
        m.cards[0].showDepartment = showDept
        m.cards[0].cardData = focusedPull
        m.cards[0].visible = true
        for i = 1 to 5
            m.cards[i].visible = false
        end for
        m.footerCenterLabel.text = "FULL SCREEN"
        m.footerRightLabel.text = "[Back] All Pulls   [< >] Next Pull   [^ v] Pick Pull   [OK] Dept"
    else
        m.emptyStateGroup.visible = false
        m.footerRightLabel.text = "[OK] Dept   [^ v] Focus Pull   [< >] Page   [*] Server"
        totalPages = Int((pulls.Count() + 5) / 6)
        if totalPages < 1 then totalPages = 1
        if m.pageIndex >= totalPages then m.pageIndex = 0

        startIdx = m.pageIndex * 6
        showDept = (d.showDepartmentBadge = true)
        pageCount = pulls.Count() - startIdx
        if pageCount > 6 then pageCount = 6

        ' Dynamically size & arrange cards cleanly between optional Shortage Bar and bottom-left QR / bottom-right logo
        layouts = []
        if pageCount = 1
            layouts = [
                { x: 48, y: gridTopY, w: 1824, h: tallH }
            ]
        else if pageCount = 2
            layouts = [
                { x: 48, y: gridTopY, w: 900, h: tallH },
                { x: 972, y: gridTopY, w: 900, h: tallH }
            ]
        else if pageCount = 3
            layouts = [
                { x: 48, y: gridTopY, w: 592, h: tallH },
                { x: 664, y: gridTopY, w: 592, h: tallH },
                { x: 1280, y: gridTopY, w: 592, h: tallH }
            ]
        else if pageCount = 4
            layouts = [
                { x: 48, y: gridTopY, w: 900, h: rowH },
                { x: 972, y: gridTopY, w: 900, h: rowH },
                { x: 48, y: row2Y, w: 900, h: rowH },
                { x: 972, y: row2Y, w: 900, h: rowH }
            ]
        else
            layouts = [
                { x: 48, y: gridTopY, w: 592, h: rowH },
                { x: 664, y: gridTopY, w: 592, h: rowH },
                { x: 1280, y: gridTopY, w: 592, h: rowH },
                { x: 48, y: row2Y, w: 592, h: rowH },
                { x: 664, y: row2Y, w: 592, h: rowH },
                { x: 1280, y: row2Y, w: 592, h: rowH }
            ]
        end if

        for i = 0 to 5
            idx = startIdx + i
            if idx < pulls.Count() and i < layouts.Count()
                slot = layouts[i]
                m.cards[i].translation = [slot.x, slot.y]
                m.cards[i].cardWidth = slot.w
                m.cards[i].cardHeight = slot.h
                m.cards[i].showDepartment = showDept
                m.cards[i].cardData = pulls[idx]
                m.cards[i].visible = true
            else
                m.cards[i].visible = false
            end if
        end for

        m.footerCenterLabel.text = "Page " + Str(m.pageIndex + 1).Trim() + " / " + Str(totalPages).Trim()
    end if

    statusText = "LIVE"
    if m.paused then statusText = "PAUSED"
    m.footerLeftLabel.text = statusText + "  •  " + Str(pulls.Count()).Trim() + " active pull(s)  •  " + m.serverUrl
end sub

sub openDepartmentPicker()
    closePullFocusPicker()

    ' Rebuild a fresh LabelList so itemSelected always fires even if re-picking the same row
    if m.deptList <> invalid
        m.deptList.unobserveField("itemSelected")
        m.deptListHost.removeChild(m.deptList)
        m.deptList = invalid
    end if

    list = CreateObject("roSGNode", "LabelList")
    list.itemSize = [620, 62]
    list.numRows = 9
    list.color = "0xE2E8F0FF"
    list.focusedColor = "0x020617FF"
    list.focusBitmapBlendColor = "0x38BDF8FF"
    list.font = "font:SmallBoldSystemFont"
    list.focusedFont = "font:SmallBoldSystemFont"

    content = CreateObject("roSGNode", "ContentNode")
    selectedIdx = 0
    for i = 0 to m.deptOptions.Count() - 1
        opt = m.deptOptions[i]
        row = content.createChild("ContentNode")
        row.title = opt.label
        if opt.id = m.department and opt.rotate = m.rotateMode
            selectedIdx = i
        end if
    end for
    list.content = content
    list.observeField("itemSelected", "onDeptSelected")

    m.deptListHost.appendChild(list)
    m.deptList = list

    m.deptOverlay.visible = true
    m.deptList.jumpToItem = selectedIdx
    m.deptList.setFocus(true)
end sub

sub closeDepartmentPicker()
    if m.deptList <> invalid
        m.deptList.setFocus(false)
        m.deptList.unobserveField("itemSelected")
        m.deptListHost.removeChild(m.deptList)
        m.deptList = invalid
    end if
    m.deptOverlay.visible = false
    m.top.setFocus(true)
end sub

sub onDeptSelected()
    if m.deptList = invalid then return
    idx = m.deptList.itemSelected
    if idx < 0 or idx >= m.deptOptions.Count() then return

    opt = m.deptOptions[idx]
    m.department = opt.id
    m.rotateMode = opt.rotate
    m.focusedPullId = ""
    m.pageIndex = 0
    m.rotateIndex = 0

    saveSetting("department", m.department)
    if m.rotateMode
        saveSetting("rotateMode", "true")
    else
        saveSetting("rotateMode", "false")
    end if

    closeDepartmentPicker()
    fetchBoardNow()
end sub

sub openPullFocusPicker()
    closeDepartmentPicker()

    if m.boardData = invalid or m.boardData.pulls = invalid or m.boardData.pulls.Count() = 0
        openDepartmentPicker()
        return
    end if

    if m.pullFocusList <> invalid
        m.pullFocusList.unobserveField("itemSelected")
        m.pullFocusListHost.removeChild(m.pullFocusList)
        m.pullFocusList = invalid
    end if

    list = CreateObject("roSGNode", "LabelList")
    list.itemSize = [920, 68]
    list.numRows = 8
    list.color = "0xE2E8F0FF"
    list.focusedColor = "0x020617FF"
    list.focusBitmapBlendColor = "0xF59E0BFF"
    list.font = "font:SmallBoldSystemFont"
    list.focusedFont = "font:SmallBoldSystemFont"

    pulls = m.boardData.pulls
    m.pullFocusIds = [""]
    content = CreateObject("roSGNode", "ContentNode")

    allItem = content.createChild("ContentNode")
    allItem.title = "Show All Pulls (" + Str(pulls.Count()).Trim() + " active)"

    selectedIdx = 0
    for i = 0 to pulls.Count() - 1
        p = pulls[i]
        m.pullFocusIds.Push(p.id)
        row = content.createChild("ContentNode")
        prefix = Str(i + 1).Trim() + ". "
        suffix = ""
        if p.progressLabel <> invalid and p.progressLabel <> ""
            suffix = "  (" + p.progressLabel + ")"
        end if
        row.title = prefix + p.jobName + suffix
        if p.id = m.focusedPullId
            selectedIdx = i + 1
        end if
    end for

    list.content = content
    list.observeField("itemSelected", "onPullFocusSelected")

    m.pullFocusListHost.appendChild(list)
    m.pullFocusList = list

    m.pullFocusOverlay.visible = true
    m.pullFocusList.jumpToItem = selectedIdx
    m.pullFocusList.setFocus(true)
end sub

sub closePullFocusPicker()
    if m.pullFocusList <> invalid
        m.pullFocusList.setFocus(false)
        m.pullFocusList.unobserveField("itemSelected")
        m.pullFocusListHost.removeChild(m.pullFocusList)
        m.pullFocusList = invalid
    end if
    m.pullFocusOverlay.visible = false
    m.top.setFocus(true)
end sub

sub onPullFocusSelected()
    if m.pullFocusList = invalid then return
    idx = m.pullFocusList.itemSelected
    if idx < 0 or idx >= m.pullFocusIds.Count() then return
    m.focusedPullId = m.pullFocusIds[idx]
    closePullFocusPicker()
    renderBoard()
end sub

sub openServerUrlDialog()
    closeDepartmentPicker()
    closePullFocusPicker()
    dlg = CreateObject("roSGNode", "KeyboardDialog")
    dlg.title = "Pull Board Server URL"
    dlg.message = ["Enter the LAN address shown when you run 'npm start' (e.g. http://192.168.1.50:3000)"]
    dlg.text = m.serverUrl
    dlg.buttons = ["Save & Connect", "Cancel"]
    dlg.observeField("buttonSelected", "onServerDialogButton")
    m.top.dialog = dlg
end sub

sub onServerDialogButton()
    dlg = m.top.dialog
    if dlg = invalid then return

    if dlg.buttonSelected = 0
        entered = dlg.text.Trim()
        if entered <> ""
            if Left(entered, 7) <> "http://" and Left(entered, 8) <> "https://"
                entered = "http://" + entered
            end if
            m.serverUrl = entered
            saveSetting("serverUrl", m.serverUrl)
            m.boardData = invalid
            fetchBoardNow()
        end if
    end if

    m.top.dialog = invalid
    m.top.setFocus(true)
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false

    if m.deptOverlay.visible
        if key = "back"
            closeDepartmentPicker()
            return true
        else if key = "options"
            openServerUrlDialog()
            return true
        end if
        return false
    end if

    if m.pullFocusOverlay.visible
        if key = "back"
            closePullFocusPicker()
            return true
        else if key = "options"
            openServerUrlDialog()
            return true
        end if
        return false
    end if

    if key = "back" and m.focusedPullId <> ""
        m.focusedPullId = ""
        renderBoard()
        return true
    else if key = "OK"
        openDepartmentPicker()
        return true
    else if key = "up" or key = "down"
        openPullFocusPicker()
        return true
    else if key = "options"
        openServerUrlDialog()
        return true
    else if key = "right"
        if m.boardData <> invalid and m.boardData.pulls <> invalid and m.boardData.pulls.Count() > 0
            pulls = m.boardData.pulls
            if m.focusedPullId <> ""
                curIdx = 0
                for i = 0 to pulls.Count() - 1
                    if pulls[i].id = m.focusedPullId
                        curIdx = i
                        exit for
                    end if
                end for
                m.focusedPullId = pulls[(curIdx + 1) mod pulls.Count()].id
                renderBoard()
            else
                totalPages = Int((pulls.Count() + 5) / 6)
                if totalPages > 1
                    m.pageIndex = (m.pageIndex + 1) mod totalPages
                    renderBoard()
                else if m.rotateMode
                    m.rotateIndex = (m.rotateIndex + 1) mod m.rotateOrder.Count()
                    fetchBoardNow()
                end if
            end if
        end if
        return true
    else if key = "left"
        if m.boardData <> invalid and m.boardData.pulls <> invalid and m.boardData.pulls.Count() > 0
            pulls = m.boardData.pulls
            if m.focusedPullId <> ""
                curIdx = 0
                for i = 0 to pulls.Count() - 1
                    if pulls[i].id = m.focusedPullId
                        curIdx = i
                        exit for
                    end if
                end for
                m.focusedPullId = pulls[(curIdx - 1 + pulls.Count()) mod pulls.Count()].id
                renderBoard()
            else
                totalPages = Int((pulls.Count() + 5) / 6)
                if totalPages > 1
                    m.pageIndex = (m.pageIndex - 1 + totalPages) mod totalPages
                    renderBoard()
                else if m.rotateMode
                    m.rotateIndex = (m.rotateIndex - 1 + m.rotateOrder.Count()) mod m.rotateOrder.Count()
                    fetchBoardNow()
                end if
            end if
        end if
        return true
    else if key = "play"
        m.paused = not m.paused
        fetchBoardNow()
        return true
    end if

    return false
end function
