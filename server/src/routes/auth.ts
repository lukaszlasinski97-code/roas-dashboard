import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { hashPassword, signToken, verifyPassword } from "../services/auth";
import { requireAuth } from "../middleware/auth";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Nieprawidłowe dane logowania" });
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.active) {
    return res.status(401).json({ error: "Nieprawidłowy e-mail lub hasło" });
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: "Nieprawidłowy e-mail lub hasło" });
  }

  const token = signToken({ userId: user.id, role: user.role });
  res.json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) return res.status(404).json({ error: "Nie znaleziono użytkownika" });
  res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
});

// Only an existing admin can create new users (bootstrap admin is created via seed script).
const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  role: z.enum(["ADMIN", "SALES"]),
});

authRouter.post("/users", requireAuth, async (req, res) => {
  if (req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: "Tylko administrator może dodawać użytkowników" });
  }
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane" });
  }
  const { email, password, name, role } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) {
    return res.status(409).json({ error: "Użytkownik z tym adresem e-mail już istnieje" });
  }
  const user = await prisma.user.create({
    data: { email: email.toLowerCase(), name, role, passwordHash: await hashPassword(password) },
  });
  res.status(201).json({ id: user.id, email: user.email, name: user.name, role: user.role });
});

authRouter.get("/users", requireAuth, async (req, res) => {
  if (req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: "Brak uprawnień" });
  }
  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, role: true, active: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  res.json(users);
});

authRouter.patch("/users/:id", requireAuth, async (req, res) => {
  if (req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: "Brak uprawnień" });
  }
  const schema = z.object({
    active: z.boolean().optional(),
    role: z.enum(["ADMIN", "SALES"]).optional(),
    name: z.string().min(1).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const user = await prisma.user.update({ where: { id: req.params.id }, data: parsed.data });
  res.json({ id: user.id, email: user.email, name: user.name, role: user.role, active: user.active });
});
