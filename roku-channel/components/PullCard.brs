sub init()
    m.cardBorder = m.top.findNode("cardBorder")
    m.cardBg = m.top.findNode("cardBg")
    m.topStrip = m.top.findNode("topStrip")
    m.metaLabel = m.top.findNode("metaLabel")
    m.statusPill = m.top.findNode("statusPill")
    m.statusLabel = m.top.findNode("statusLabel")
    m.jobNameLabel = m.top.findNode("jobNameLabel")
    m.countdownBg = m.top.findNode("countdownBg")
    m.countdownLabel = m.top.findNode("countdownLabel")
    m.dateTimeLabel = m.top.findNode("dateTimeLabel")
    m.logisticsLabel = m.top.findNode("logisticsLabel")
    m.progressTrack = m.top.findNode("progressTrack")
    m.progressFill = m.top.findNode("progressFill")
    m.progressLabel = m.top.findNode("progressLabel")
    m.dividerLine = m.top.findNode("dividerLine")
    m.itemsContainer = m.top.findNode("itemsContainer")
    m.moreItemsLabel = m.top.findNode("moreItemsLabel")
    m.notesGroup = m.top.findNode("notesGroup")
    m.notesBg = m.top.findNode("notesBg")
    m.notesAccent = m.top.findNode("notesAccent")
    m.notesLabel = m.top.findNode("notesLabel")
    m.lastNotesText = ""
    m.lastNotesWidth = 0

    ' Pre-create a reusable pool of 32 checklist row labels (avoids recreating nodes every poll)
    m.itemPool = []
    for i = 0 to 31
        lbl = m.itemsContainer.createChild("Label")
        lbl.vertAlign = "center"
        lbl.ellipsizeOnTruncation = true
        lbl.visible = false
        m.itemPool.Push(lbl)
    end for
end sub

function safeColor(val as Dynamic, fallback as String) as String
    if val <> invalid and (type(val) = "roString" or type(val) = "String") and Left(val, 2) = "0x"
        return val
    end if
    return fallback
end function

function joinStrings(parts as Object, sep as String) as String
    out = ""
    for i = 0 to parts.Count() - 1
        if i > 0 then out = out + sep
        out = out + parts[i]
    end for
    return out
end function

sub onLayoutChanged()
    if m.top.cardData <> invalid
        renderCard()
    end if
end sub

sub onCardDataChanged()
    renderCard()
end sub

sub renderCard()
    d = m.top.cardData
    if d = invalid
        m.top.visible = false
        return
    end if
    m.top.visible = true

    w = m.top.cardWidth
    h = m.top.cardHeight
    if w < 300 then w = 592
    if h < 250 then h = 414

    isWideFull = (w >= 1400)
    isTall = (h >= 600)
    pad = 18
    if w >= 850 then pad = 26

    ' Frame & background
    m.cardBorder.width = w
    m.cardBorder.height = h
    m.cardBg.width = w - 4
    m.cardBg.height = h - 4
    m.topStrip.width = w - 4
    if isTall
        m.topStrip.height = 10
    else
        m.topStrip.height = 8
    end if

    accentColor = safeColor(d.accentColor, "0x38BDF8FF")
    m.topStrip.color = accentColor

    if d.urgency = "overdue"
        m.cardBorder.color = "0xF43F5EFF"
        m.cardBg.color = "0x1A0B14DC"
    else if d.urgency = "soon"
        m.cardBorder.color = "0xF59E0BFF"
        m.cardBg.color = "0x0F172AD4"
    else
        m.cardBorder.color = "0x334155FF"
        m.cardBg.color = "0x0F172AD4"
    end if

    ' Status pill & Meta row
    pillW = 158
    pillH = 32
    m.statusPill.width = pillW
    m.statusPill.height = pillH
    m.statusPill.translation = [w - pad - pillW, 18]
    m.statusLabel.width = pillW
    m.statusLabel.height = pillH
    m.statusLabel.translation = [w - pad - pillW, 18]

    m.metaLabel.translation = [pad, 18]
    m.metaLabel.width = w - pad * 2 - pillW - 14

    metaParts = []
    if m.top.showDepartment and d.departmentShort <> invalid and d.departmentShort <> ""
        metaParts.Push(d.departmentShort)
    end if
    if d.jobNumber <> invalid and d.jobNumber <> ""
        metaParts.Push(d.jobNumber)
    end if
    if d.isUrgent = true
        metaParts.Push("!! URGENT")
    end if
    if d.source = "rentman"
        metaParts.Push("RENTMAN")
    end if
    m.metaLabel.text = joinStrings(metaParts, "  •  ")
    if d.isUrgent = true
        m.metaLabel.color = "0xFDA4AFFF"
    else if m.top.showDepartment
        m.metaLabel.color = safeColor(d.departmentColor, "0x94A3B8FF")
    else
        m.metaLabel.color = "0x94A3B8FF"
    end if

    m.statusPill.color = safeColor(d.statusBg, "0x334155FF")
    m.statusLabel.color = safeColor(d.statusText, "0xF8FAFCFF")
    if d.statusLabel <> invalid then m.statusLabel.text = d.statusLabel else m.statusLabel.text = ""

    ' Job Title (bigger when full-screen)
    m.jobNameLabel.translation = [pad, 50]
    m.jobNameLabel.width = w - pad * 2
    if isWideFull
        m.jobNameLabel.font = "font:LargeBoldSystemFont"
        m.jobNameLabel.height = 54
    else
        m.jobNameLabel.font = "font:MediumBoldSystemFont"
        m.jobNameLabel.height = 42
    end if
    if d.jobName <> invalid then m.jobNameLabel.text = d.jobName else m.jobNameLabel.text = "Untitled Pull"

    ' Schedule & Logistics
    scheduleY = 98
    if isWideFull then scheduleY = 112

    m.countdownBg.translation = [pad, scheduleY]
    m.countdownLabel.translation = [pad, scheduleY]
    m.countdownBg.color = safeColor(d.countdownBg, "0x1E293BFF")
    m.countdownLabel.color = safeColor(d.countdownText, "0xE2E8F0FF")
    if d.countdownLabel <> invalid then m.countdownLabel.text = d.countdownLabel else m.countdownLabel.text = ""

    m.dateTimeLabel.translation = [pad + 204, scheduleY]
    m.dateTimeLabel.width = w - pad * 2 - 204
    if d.formattedDateTime <> invalid then m.dateTimeLabel.text = d.formattedDateTime else m.dateTimeLabel.text = ""

    logisticsY = scheduleY + 38
    m.logisticsLabel.translation = [pad, logisticsY]
    m.logisticsLabel.width = w - pad * 2
    if isWideFull
        m.logisticsLabel.font = "font:SmallBoldSystemFont"
    else
        m.logisticsLabel.font = "font:SmallestBoldSystemFont"
    end if
    if d.logisticsLine <> invalid and d.logisticsLine <> ""
        m.logisticsLabel.text = d.logisticsLine
    else
        m.logisticsLabel.text = "Dock / Tech unassigned"
    end if

    ' Progress bar (wide progressLabel so "0/6 pulled" never truncates)
    progressY = logisticsY + 38
    progLblW = 190
    trackW = w - pad * 2 - progLblW - 14
    if trackW < 120 then trackW = 120

    m.progressTrack.translation = [pad, progressY]
    m.progressTrack.width = trackW
    m.progressFill.translation = [pad, progressY]
    m.progressLabel.translation = [w - pad - progLblW, progressY - 8]
    m.progressLabel.width = progLblW

    pct = 0
    if d.progressPct <> invalid then pct = d.progressPct
    if pct < 0 then pct = 0
    if pct > 100 then pct = 100
    m.progressFill.width = Int(trackW * pct / 100)
    if pct = 100
        m.progressFill.color = "0x10B981FF"
    else
        m.progressFill.color = accentColor
    end if
    if d.progressLabel <> invalid then m.progressLabel.text = d.progressLabel else m.progressLabel.text = "0/0 pulled"

    dividerY = progressY + 24
    m.dividerLine.translation = [pad, dividerY]
    m.dividerLine.width = w - pad * 2

    ' Notes pinned cleanly to bottom of card
    hasNotes = (d.notes <> invalid and d.notes <> "")
    notesH = 46
    if isTall then notesH = 58
    notesY = h - notesH - 16

    if hasNotes
        m.notesGroup.visible = true
        m.notesGroup.translation = [pad, notesY]
        m.notesBg.width = w - pad * 2
        m.notesBg.height = notesH
        m.notesAccent.height = notesH

        nextMaxW = w - pad * 2 - 32
        nextNoteText = "NOTE: " + d.notes
        if isTall
            m.notesLabel.font = "font:SmallBoldSystemFont"
            m.notesLabel.translation = [18, 12]
            m.notesLabel.height = notesH - 16
        else
            m.notesLabel.font = "font:SmallestBoldSystemFont"
            m.notesLabel.translation = [18, 8]
            m.notesLabel.height = notesH - 12
        end if

        ' Only update text/maxWidth when changed so ScrollingLabel keeps scrolling smoothly across 5s polls
        if m.lastNotesWidth <> nextMaxW
            m.lastNotesWidth = nextMaxW
            m.notesLabel.maxWidth = nextMaxW
        end if
        if m.lastNotesText <> nextNoteText
            m.lastNotesText = nextNoteText
            m.notesLabel.text = nextNoteText
        end if
    else
        m.notesGroup.visible = false
        m.lastNotesText = ""
    end if

    ' Dynamic Checklist Area (fills ALL available height & uses 2 columns when full-screen!)
    itemsStartY = dividerY + 14
    itemsEndY = h - 16
    if hasNotes then itemsEndY = notesY - 12

    availH = itemsEndY - itemsStartY
    if availH < 60 then availH = 60

    rowH = 30
    itemFont = "font:SmallestBoldSystemFont"
    if isTall
        rowH = 44
        itemFont = "font:SmallBoldSystemFont"
    end if

    cols = 1
    if isWideFull then cols = 2

    rowsPerCol = Int(availH / rowH)
    if rowsPerCol < 1 then rowsPerCol = 1

    maxSlots = rowsPerCol * cols
    if maxSlots > m.itemPool.Count() then maxSlots = m.itemPool.Count()

    items = d.items
    if items = invalid then items = []
    extraCount = 0
    if d.moreItemsCount <> invalid then extraCount = d.moreItemsCount
    totalRealItems = items.Count() + extraCount

    ' Reserve last slot for "+ N more" if items exceed available slots
    renderSlots = maxSlots
    showMore = false
    if totalRealItems > maxSlots and maxSlots > 1
        renderSlots = maxSlots - 1
        showMore = true
    end if

    colGap = 36
    colW = w - pad * 2
    if cols = 2 then colW = Int((w - pad * 2 - colGap) / 2)

    for i = 0 to m.itemPool.Count() - 1
        lbl = m.itemPool[i]
        if i < renderSlots and i < items.Count()
            item = items[i]
            colIdx = Int(i / rowsPerCol)
            rowIdx = i mod rowsPerCol
            xPos = pad + colIdx * (colW + colGap)
            yPos = itemsStartY + rowIdx * rowH

            lbl.visible = true
            lbl.translation = [xPos, yPos]
            lbl.width = colW
            lbl.height = rowH
            lbl.font = itemFont
            lbl.text = item.label
            if item.pulled = true
                lbl.color = "0x64748BFF"
            else
                lbl.color = "0xF8FAFCFF"
            end if
        else
            lbl.visible = false
            lbl.text = ""
        end if
    end for

    if showMore
        remaining = totalRealItems - renderSlots
        lastCol = Int(renderSlots / rowsPerCol)
        lastRow = renderSlots mod rowsPerCol
        m.moreItemsLabel.visible = true
        m.moreItemsLabel.translation = [pad + lastCol * (colW + colGap), itemsStartY + lastRow * rowH]
        m.moreItemsLabel.width = colW
        m.moreItemsLabel.height = rowH
        m.moreItemsLabel.font = itemFont
        m.moreItemsLabel.text = "+ " + Str(remaining).Trim() + " more item(s) on pull sheet"
    else
        m.moreItemsLabel.visible = false
    end if
end sub
