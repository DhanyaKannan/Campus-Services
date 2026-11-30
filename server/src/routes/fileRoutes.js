const express = require('express');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { fileIdParamSchema } = require('../validators/complaintValidators');
const fileController = require('../controllers/fileController');

const router = express.Router();

router.use(authenticate);

router.get('/:fileId', validate({ params: fileIdParamSchema }), fileController.downloadFile);

module.exports = router;
