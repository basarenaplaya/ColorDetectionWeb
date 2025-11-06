import express from 'express';
const router = express.Router();


// just ll check
router.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

export default router;


