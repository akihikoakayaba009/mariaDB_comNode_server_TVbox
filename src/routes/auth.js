// src/routes/auth.js
import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import dotenv from 'dotenv';
dotenv.config();

const router = Router();

/**
 * POST /api/auth/login
 * body: { email, senha }
 */
router.post(
  '/login',
  body('email').isEmail(),
  body('senha').isLength({ min: 6 }),
  async (req, res) => {
    // validação de campo
    const errors = validationResult(req);
    if (!errors.isEmpty())
      return res.status(400).json({ errors: errors.array() });

    const { email, senha } = req.body;
    const [rows] = await pool.execute(
      'SELECT id, senha_hash FROM usuarios WHERE email = ?',
      [email]
    );
    const user = rows[0];
    if (!user)
      return res.status(401).json({ message: 'Credenciais inválidas' });

    const ok = await bcrypt.compare(senha, user.senha_hash);
    if (!ok)
      return res.status(401).json({ message: 'Credenciais inválidas' });

    const token = jwt.sign(
      { sub: user.id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '2h' }
    );

    res.json({ access_token: token, token_type: 'bearer' });
  }
);

export default router;
