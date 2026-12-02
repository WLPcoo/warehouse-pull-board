/**
 * Warehouse Pull Board — Google Drive Backup + Automatic Pull Sheets Inbox Bridge
 * Target Backups Folder: mediaguy08@gmail.com -> Work / Pulls Backup
 * Target Inbox Folder:   mediaguy08@gmail.com -> Work / Pull Sheets Inbox
 *
 * UPDATING AN EXISTING DEPLOYMENT (30 seconds):
 * 1. Open your project at https://script.google.com (signed into mediaguy08@gmail.com)
 * 2. Replace Code.gs with this script (keep your same SECRET_TOKEN!)
 * 3. Click Deploy -> Manage deployments -> Edit (pencil icon) -> Version: "New version" -> Deploy
 *    (Approve DocumentApp / SpreadsheetApp permission if prompted so Keep -> Google Docs can be read!)
 */

var DEFAULT_FOLDER_ID = '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s';       // Work / Pulls Backup
var DEFAULT_INBOX_FOLDER_ID = '1g0ZJ4fUlM62zf03KB3Q_c0w7ZLxOL5km'; // Work / Pull Sheets Inbox
var SECRET_TOKEN = 'CHANGE-ME-TO-A-SECRET-KEY';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function resolveTargetFile(file) {
  if (file.getMimeType() === 'application/vnd.google-apps.shortcut' && typeof file.getTargetId === 'function') {
    var targetId = file.getTargetId();
    if (targetId) {
      return DriveApp.getFileById(targetId);
    }
  }
  return file;
}

function exportGoogleFileText(fileId, exportMime) {
  // Primary: Drive REST API v3 export via UrlFetchApp (returns full, untruncated text)
  try {
    var url =
      'https://www.googleapis.com/drive/v3/files/' +
      encodeURIComponent(fileId) +
      '/export?mimeType=' +
      encodeURIComponent(exportMime);
    var resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() === 200) {
      return resp.getContentText('UTF-8').replace(/^\uFEFF/, '');
    }
    throw new Error('Drive export HTTP ' + resp.getResponseCode() + ': ' + resp.getContentText());
  } catch (fetchErr) {
    // Fallback: Drive Advanced Service (extracts body if wrapper throws Response Code: 200)
    try {
      var exported = Drive.Files.export(fileId, exportMime, { alt: 'media' });
      var raw =
        typeof exported === 'string'
          ? exported
          : exported && typeof exported.getContentText === 'function'
            ? exported.getContentText('UTF-8')
            : exported && typeof exported.getDataAsString === 'function'
              ? exported.getDataAsString('UTF-8')
              : exported && typeof exported.getBlob === 'function'
                ? exported.getBlob().getDataAsString('UTF-8')
                : String(exported || '');
      return raw.replace(/^\uFEFF/, '');
    } catch (advErr) {
      var msg = String(advErr && advErr.message ? advErr.message : advErr);
      var match200 = msg.match(/Response Code:\s*200\.\s*Message:\s*([\s\S]*)/i);
      if (match200 && match200[1]) {
        return match200[1].replace(/^\uFEFF/, '');
      }
      throw fetchErr;
    }
  }
}

function extractFileText(file) {
  var actual = resolveTargetFile(file);
  var mime = actual.getMimeType();
  if (mime === MimeType.GOOGLE_DOCS || mime === 'application/vnd.google-apps.document') {
    return exportGoogleFileText(actual.getId(), 'text/plain');
  }
  if (mime === MimeType.GOOGLE_SHEETS || mime === 'application/vnd.google-apps.spreadsheet') {
    var csv = exportGoogleFileText(actual.getId(), 'text/csv');
    var rows = Utilities.parseCsv(csv);
    return rows
      .map(function(r) { return r.join('\t').trim(); })
      .filter(function(line) { return line.length > 0; })
      .join('\n');
  }
  if (
    mime === 'text/plain' ||
    mime === 'text/csv' ||
    mime === 'text/markdown' ||
    mime === 'application/csv' ||
    /\.(txt|csv|md)$/i.test(actual.getName())
  ) {
    return actual.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '');
  }
  throw new Error('Unsupported file type (' + mime + '). Use Google Docs, Google Sheets, .txt, or .csv.');
}

// Run this function once in script.google.com to authorize Docs/Sheets access & inspect your Inbox
function testInbox() {
  var inFolder = DriveApp.getFolderById(DEFAULT_INBOX_FOLDER_ID);
  Logger.log('Inbox folder: ' + inFolder.getName());
  var it = inFolder.getFiles();
  var count = 0;
  while (it.hasNext()) {
    count++;
    var f = it.next();
    try {
      var txt = extractFileText(f);
      Logger.log('READ OK: ' + f.getName() + ' (' + f.getMimeType() + ') -> ' + txt.length + ' chars: ' + txt.slice(0, 120));
    } catch (err) {
      Logger.log('READ ERROR: ' + f.getName() + ' (' + f.getMimeType() + ') -> ' + err);
    }
  }
  if (count === 0) {
    Logger.log('No files found directly inside ' + inFolder.getName());
  }
}

function getOrCreateImportedSubfolder(parentFolder) {
  var subIter = parentFolder.getFoldersByName('Imported');
  if (subIter.hasNext()) {
    return subIter.next();
  }
  return parentFolder.createFolder('Imported');
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents || '{}');

    if (SECRET_TOKEN && data.secret !== SECRET_TOKEN) {
      return jsonOut({ ok: false, error: 'Invalid Google Drive bridge secret token.' });
    }

    var folderId = data.folderId || DEFAULT_FOLDER_ID;
    var inboxFolderId = data.inboxFolderId || DEFAULT_INBOX_FOLDER_ID;
    var action = data.action || '';

    if (action === 'ping') {
      var folder = DriveApp.getFolderById(folderId);
      var count = 0;
      var iter = folder.getFiles();
      while (iter.hasNext()) {
        iter.next();
        count++;
      }
      var inboxName = '';
      try {
        inboxName = DriveApp.getFolderById(inboxFolderId).getName();
      } catch (ignore) {}
      return jsonOut({
        ok: true,
        folderName: folder.getName(),
        inboxFolderName: inboxName,
        fileCount: count
      });
    }

    if (action === 'upload') {
      var bFolder = DriveApp.getFolderById(folderId);
      var filename = String(data.filename || 'pullboard-backup.json');
      var mimeType = String(data.mimeType || 'application/json');
      var content = String(data.content || '');

      var existing = bFolder.getFilesByName(filename);
      var file;
      if (existing.hasNext()) {
        file = existing.next();
        file.setContent(content);
      } else {
        file = bFolder.createFile(filename, content, mimeType);
      }

      return jsonOut({
        ok: true,
        id: file.getId(),
        name: file.getName(),
        url: file.getUrl()
      });
    }

    if (action === 'list') {
      var lFolder = DriveApp.getFolderById(folderId);
      var files = [];
      var it = lFolder.getFiles();
      while (it.hasNext()) {
        var f = it.next();
        files.push({
          id: f.getId(),
          name: f.getName(),
          mimeType: f.getMimeType(),
          sizeBytes: f.getSize(),
          modifiedAt: f.getLastUpdated().toISOString(),
          url: f.getUrl()
        });
      }
      files.sort(function(a, b) {
        return a.modifiedAt < b.modifiedAt ? 1 : -1;
      });
      return jsonOut({ ok: true, files: files.slice(0, 60) });
    }

    if (action === 'download') {
      var fileId = String(data.fileId || '');
      if (!fileId) {
        return jsonOut({ ok: false, error: 'Missing fileId.' });
      }
      var target = DriveApp.getFileById(fileId);
      return jsonOut({
        ok: true,
        id: target.getId(),
        name: target.getName(),
        content: target.getBlob().getDataAsString('UTF-8')
      });
    }

    // --- Automatic Pull Sheets Inbox ---
    if (action === 'listInbox') {
      var inFolder = DriveApp.getFolderById(inboxFolderId);
      var inboxFiles = [];
      var skippedFiles = [];
      var itIn = inFolder.getFiles();
      while (itIn.hasNext()) {
        var docFile = itIn.next();
        try {
          var text = extractFileText(docFile);
          if (text && text.trim().length > 0) {
            inboxFiles.push({
              id: docFile.getId(),
              name: docFile.getName(),
              mimeType: docFile.getMimeType(),
              modifiedAt: docFile.getLastUpdated().toISOString(),
              url: docFile.getUrl(),
              text: text
            });
          } else {
            skippedFiles.push({
              name: docFile.getName(),
              mimeType: docFile.getMimeType(),
              reason: 'Document text was empty.'
            });
          }
        } catch (readErr) {
          skippedFiles.push({
            name: docFile.getName(),
            mimeType: docFile.getMimeType(),
            reason: String(readErr)
          });
        }
      }
      return jsonOut({
        ok: true,
        folderName: inFolder.getName(),
        files: inboxFiles,
        skipped: skippedFiles
      });
    }

    if (action === 'markImported') {
      var impFileId = String(data.fileId || '');
      if (!impFileId) {
        return jsonOut({ ok: false, error: 'Missing fileId.' });
      }
      var inParent = DriveApp.getFolderById(inboxFolderId);
      var importedSub = getOrCreateImportedSubfolder(inParent);
      var moveTarget = DriveApp.getFileById(impFileId);
      moveTarget.moveTo(importedSub);
      return jsonOut({ ok: true, movedTo: importedSub.getName() });
    }

    return jsonOut({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
