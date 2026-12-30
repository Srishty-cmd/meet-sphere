const { randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { mkdir, open, unlink } = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { connection, mongo } = require('mongoose');
const { isProduction } = require('../config/env');

const directory = path.resolve(process.env.GROUP_UPLOAD_DIR || path.join(__dirname, '../uploads'));
const storageMode = process.env.GROUP_UPLOAD_STORAGE || (isProduction ? 'gridfs' : 'disk');
if (!['gridfs', 'disk'].includes(storageMode)) throw new Error('GROUP_UPLOAD_STORAGE must be gridfs or disk');

function bucket() {
  return new mongo.GridFSBucket(connection.db, { bucketName: 'groupAttachments' });
}
const fileKinds = new Map([
  ['image/jpeg', { suffix: '.jpg', type: 'image', matches: (b) => b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) }],
  ['image/png', { suffix: '.png', type: 'image', matches: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  ['image/gif', { suffix: '.gif', type: 'image', matches: (b) => ['GIF87a', 'GIF89a'].includes(b.toString('ascii', 0, 6)) }],
  ['video/mp4', { suffix: '.mp4', type: 'video', matches: (b) => b.toString('ascii', 4, 8) === 'ftyp' }],
  ['application/pdf', { suffix: '.pdf', type: 'pdf', matches: (b) => b.toString('ascii', 0, 5) === '%PDF-' }],
]);

const createDirectory = () => mkdir(directory, { recursive: true });
const createFileName = (mime) => randomUUID() + fileKinds.get(mime).suffix;

async function getFileType(file) {
  const handle = await open(file.path, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(12));
    const kind = fileKinds.get(file.mimetype);
    return kind?.matches(buffer.subarray(0, bytesRead)) ? kind.type : null;
  } finally {
    await handle.close();
  }
}

function getStoredName(fileUrl) {
  const name = typeof fileUrl === 'string' && fileUrl.startsWith('/uploads/') ? fileUrl.slice(9) : '';
  return name && name !== '.' && name !== '..' && !/[\\/:\u0000-\u001f]/.test(name) ? name : null;
}

async function removeFile(filename) {
  if (!filename) return;
  try {
    await unlink(path.join(directory, filename));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Could not remove a group attachment:', error.code);
  }
}

async function deleteStoredFile(attachmentId, fileUrl) {
  if (!attachmentId) return removeFile(getStoredName(fileUrl));
  try {
    await bucket().delete(attachmentId);
  } catch (error) {
    console.error('Could not remove a GridFS attachment:', error.name);
  }
}

async function persistFile(file) {
  if (storageMode === 'disk') return undefined;
  const upload = bucket().openUploadStream(file.filename);
  try {
    await pipeline(createReadStream(file.path), upload);
    return upload.id;
  } catch (error) {
    await upload.abort().catch(() => deleteStoredFile(upload.id));
    throw error;
  }
}

async function streamFile(attachmentId, filename, res) {
  const storage = bucket();
  const [file] = await storage.find({ _id: attachmentId }).limit(1).toArray();
  if (!file) return res.status(404).json({ message: 'Attachment not found' });
  res.attachment(filename || file.filename);
  res.type('application/octet-stream');
  res.set('Content-Length', String(file.length));
  if (res.req.method === 'HEAD') return res.end();
  return pipeline(storage.openDownloadStream(attachmentId), res);
}

module.exports = {
  directory, fileKinds, createDirectory, createFileName, getFileType, getStoredName, removeFile,
  persistFile, deleteStoredFile, streamFile,
};
