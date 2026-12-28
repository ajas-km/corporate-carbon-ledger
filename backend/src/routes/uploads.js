import multer from 'multer';
import { ApiError, success } from '../middleware/http.js';
import { ingest } from '../services/ingestion.js';
import { sampleInput } from '../services/ledger.js';

const receive = multer({
  storage: multer.memoryStorage(),
  // Busboy signals its limit at equality. The parser checks the inclusive 10 MB boundary.
  limits: { fileSize: 10 * 1024 * 1024 + 1, files: 1, fields: 3, fieldSize: 128, parts: 5 },
}).single('file');

export function receiveLedger(req, res, next) {
  receive(req, res, err => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'FILE_TOO_LARGE', 'Maximum file size is 10 MB.'));
    next(new ApiError(400, 'VALIDATION_ERROR', 'Send one ledger file and valid batch settings.'));
  });
}

export async function upload(req, res) {
  let input;
  let settings = req.body;
  if (req.file) {
    input = { bytes: req.file.buffer, filename: req.file.originalname };
  } else if (req.ledgerBytes && Array.isArray(req.body?.rows)) {
    const { rows, ...metadata } = req.body;
    settings = metadata;
    input = { bytes: req.ledgerBytes, filename: 'ledger.json', directJson: true };
  } else throw new ApiError(400, 'VALIDATION_ERROR', 'Supply a file or a JSON rows array.');
  success(req, res, await ingest(req.scope, req.identity.user, input, settings, req.sessionVersion), 201);
}

export async function sample(req, res) {
  success(req, res, await ingest(req.scope, req.identity.user, await sampleInput(), req.body, req.sessionVersion), 201);
}
