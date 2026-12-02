/**
 * Warehouse Pull Board — Google Drive Backup & Restore Bridge
 * Target Folder: mediaguy08@gmail.com -> Work / Pulls Backup
 *
 * SETUP (2 minutes, one-time):
 * 1. Go to https://script.google.com while signed into mediaguy08@gmail.com
 * 2. Click "New project" -> replace everything in Code.gs with this script
 * 3. Change SECRET_TOKEN below to any secret passphrase you choose
 * 4. Click Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me (mediaguy08@gmail.com)
 *    - Who has access: Anyone
 * 5. Authorize when prompted, copy the Web app URL (https://script.google.com/macros/s/.../exec)
 * 6. Paste that URL + SECRET_TOKEN into Pull Board -> Settings -> Google Drive
 */

var DEFAULT_FOLDER_ID = '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s'; // Work / Pulls Backup
var SECRET_TOKEN = 'CHANGE-ME-TO-A-SECRET-KEY';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents || '{}');

    if (SECRET_TOKEN && data.secret !== SECRET_TOKEN) {
      return jsonOut({ ok: false, error: 'Invalid Google Drive bridge secret token.' });
    }

    var folderId = data.folderId || DEFAULT_FOLDER_ID;
    var folder = DriveApp.getFolderById(folderId);
    var action = data.action || '';

    if (action === 'ping') {
      var count = 0;
      var iter = folder.getFiles();
      while (iter.hasNext()) {
        iter.next();
        count++;
      }
      return jsonOut({
        ok: true,
        folderName: folder.getName(),
        fileCount: count
      });
    }

    if (action === 'upload') {
      var filename = String(data.filename || 'pullboard-backup.json');
      var mimeType = String(data.mimeType || 'application/json');
      var content = String(data.content || '');

      // Update today's file in-place if it already exists (avoids duplicate clutter)
      var existing = folder.getFilesByName(filename);
      var file;
      if (existing.hasNext()) {
        file = existing.next();
        file.setContent(content);
      } else {
        file = folder.createFile(filename, content, mimeType);
      }

      return jsonOut({
        ok: true,
        id: file.getId(),
        name: file.getName(),
        url: file.getUrl()
      });
    }

    if (action === 'list') {
      var files = [];
      var it = folder.getFiles();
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

    return jsonOut({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
