sub init()
    m.top.backgroundColor = "0x020617FF"

    ' Registry for per-TV persistence (remembers department & server URL across reboots)
    m.reg = CreateObject("roRegistrySection", "WarehousePullBoard")
    m.serverUrl = loadSetting("serverUrl", GetDefaultServerUrl())
    m.department = loadSetting("department", "all")
    m.rotateMode = (loadSetting("rotateMode", "false") = "true")

    m.rotateOrder = ["audio", "lighting", "video", "staging-rigging", "power-cable", "trucking"]
    m.rotateIndex = 0
    m.pageIndex = 0
    m.paused = false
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
    m.qrGroup = m.top.findNode("qrGroup")
    m.qrPoster = m.top.findNode("qrPoster")
    m.lastQrUrl = ""
    m.emptyStateGroup = m.top.findNode("emptyStateGroup")
    m.emptyTitleLabel = m.top.findNode("emptyTitleLabel")
    m.emptyBodyLabel = m.top.findNode("emptyBodyLabel")
    m.statusDot = m.top.findNode("statusDot")
    m.footerLeftLabel = m.top.findNode("footerLeftLabel")
    m.footerCenterLabel = m.top.findNode("footerCenterLabel")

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
    m.deptList = m.top.findNode("deptList")
    m.deptOptions = [
        { id: "all", rotate: false, label: "All Warehouse (Overview Grid)" },
        { id: "all", rotate: true, label: "All Warehouse (Auto-Rotate Depts)" },
        { id: "audio", rotate: false, label: "Audio Department" },
        { id: "lighting", rotate: false, label: "Lighting Department" },
        { id: "video", rotate: false, label: "Video Department" },
        { id: "staging-rigging", rotate: false, label: "Staging / Rigging Department" },
        { id: "power-cable", rotate: false, label: "Power / Cable Department" },
        { id: "trucking", rotate: false, label: "Trucking Department" }
    ]

    content = CreateObject("roSGNode", "ContentNode")
    for each opt in m.deptOptions
        item = content.createChild("ContentNode")
        item.title = opt.label
    end for
    m.deptList.content = content
    m.deptList.observeField("itemSelected", "onDeptSelected")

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
    if m.paused or m.deptOverlay.visible or m.top.dialog <> invalid then return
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

    if pulls.Count() = 0
        hideAllCards()
        m.emptyStateGroup.visible = true
        m.emptyTitleLabel.text = "All Clear — No Active Pulls"
        m.emptyBodyLabel.text = "No open pull sheets for " + d.departmentName + "." + Chr(10) + "Add pulls from the Floor Manager or paste from Google Keep and they will appear here automatically."
        m.footerCenterLabel.text = "0 Active Pulls"
    else
        m.emptyStateGroup.visible = false
        totalPages = Int((pulls.Count() + 5) / 6)
        if totalPages < 1 then totalPages = 1
        if m.pageIndex >= totalPages then m.pageIndex = 0

        startIdx = m.pageIndex * 6
        showDept = (d.showDepartmentBadge = true)
        pageCount = pulls.Count() - startIdx
        if pageCount > 6 then pageCount = 6

        ' Dynamically size & arrange cards so 1-3 pulls fill the screen cleanly above the bottom-right logo bug
        layouts = []
        if pageCount = 1
            layouts = [
                { x: 48, y: 156, w: 1824, h: 810 }
            ]
        else if pageCount = 2
            layouts = [
                { x: 48, y: 156, w: 900, h: 810 },
                { x: 972, y: 156, w: 900, h: 810 }
            ]
        else if pageCount = 3
            layouts = [
                { x: 48, y: 156, w: 592, h: 810 },
                { x: 664, y: 156, w: 592, h: 810 },
                { x: 1280, y: 156, w: 592, h: 810 }
            ]
        else if pageCount = 4
            layouts = [
                { x: 48, y: 156, w: 900, h: 394 },
                { x: 972, y: 156, w: 900, h: 394 },
                { x: 48, y: 572, w: 900, h: 394 },
                { x: 972, y: 572, w: 900, h: 394 }
            ]
        else
            layouts = [
                { x: 48, y: 156, w: 592, h: 394 },
                { x: 664, y: 156, w: 592, h: 394 },
                { x: 1280, y: 156, w: 592, h: 394 },
                { x: 48, y: 572, w: 592, h: 394 },
                { x: 664, y: 572, w: 592, h: 394 },
                { x: 1280, y: 572, w: 592, h: 394 }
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
    m.deptOverlay.visible = true
    selectedIdx = 0
    for i = 0 to m.deptOptions.Count() - 1
        opt = m.deptOptions[i]
        if opt.id = m.department and opt.rotate = m.rotateMode
            selectedIdx = i
            exit for
        end if
    end for
    m.deptList.jumpToItem = selectedIdx
    m.deptList.setFocus(true)
end sub

sub closeDepartmentPicker()
    m.deptOverlay.visible = false
    m.top.setFocus(true)
end sub

sub onDeptSelected()
    idx = m.deptList.itemSelected
    if idx < 0 or idx >= m.deptOptions.Count() then return

    opt = m.deptOptions[idx]
    m.department = opt.id
    m.rotateMode = opt.rotate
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

sub openServerUrlDialog()
    closeDepartmentPicker()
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

    if key = "OK" or key = "up" or key = "down"
        openDepartmentPicker()
        return true
    else if key = "options"
        openServerUrlDialog()
        return true
    else if key = "right"
        if m.boardData <> invalid and m.boardData.pulls <> invalid
            totalPages = Int((m.boardData.pulls.Count() + 5) / 6)
            if totalPages > 1
                m.pageIndex = (m.pageIndex + 1) mod totalPages
                renderBoard()
            else if m.rotateMode
                m.rotateIndex = (m.rotateIndex + 1) mod m.rotateOrder.Count()
                fetchBoardNow()
            end if
        end if
        return true
    else if key = "left"
        if m.boardData <> invalid and m.boardData.pulls <> invalid
            totalPages = Int((m.boardData.pulls.Count() + 5) / 6)
            if totalPages > 1
                m.pageIndex = (m.pageIndex - 1 + totalPages) mod totalPages
                renderBoard()
            else if m.rotateMode
                m.rotateIndex = (m.rotateIndex - 1 + m.rotateOrder.Count()) mod m.rotateOrder.Count()
                fetchBoardNow()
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
