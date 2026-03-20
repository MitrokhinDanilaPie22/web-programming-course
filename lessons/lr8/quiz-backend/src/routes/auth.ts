// Импортируем необходимые зависимости
import { Hono } from "hono"
import { sign } from "hono/jwt"
import { verify } from "hono/jwt"
import { githubCodeSchema } from "../utils/validation.js"
import { prisma } from "../lib/prisma.js"
import { getGitHubUserByCode } from "../services/github.js"

// Создаём экземпляр роутера
const auth = new Hono()

// Секрет для подписи JWT (берётся из переменных окружения)
const JWT_SECRET = process.env.JWT_SECRET!

// ==========================
// POST /github/callback
// ==========================
// Этот эндпоинт вызывается после авторизации через GitHub
auth.post("/github/callback", async (c) => {
  try {
    // Получаем тело запроса (ожидаем { code })
    const body = await c.req.json()

    // Валидируем данные (например через zod)
    const result = githubCodeSchema.safeParse(body)
    if (!result.success) {
      return c.json({ error: "Invalid code" }, 400)
    }

    // Достаём code из валидированных данных
    const { code } = result.data

    // Получаем пользователя GitHub по коду авторизации
    const githubUser = await getGitHubUserByCode(code)

    // Создаём или обновляем пользователя в базе
    const user = await prisma.user.upsert({
      // Ищем по githubId
      where: { githubId: githubUser.id },

      // Если пользователь уже есть — обновляем данные
      update: {
        email: githubUser.email ?? "no-email@github.com",
        name: githubUser.name
      },

      // Если нет — создаём нового
      create: {
        githubId: githubUser.id,
        email: githubUser.email ?? "no-email@github.com",
        name: githubUser.name
      }
    })

    // Создаём JWT токен
    const token = await sign(
      {
        userId: user.id,
        email: user.email
      },
      JWT_SECRET,
      "HS256" // алгоритм подписи
    )

    // Возвращаем токен и пользователя
    return c.json({
      token,
      user
    })

  } catch (error) {
    // Обработка ошибок
    return c.json({ error: "Server error" }, 500)
  }
})

// Экспортируем роутер
export default auth

// ==========================
// Функция проверки JWT токена
// ==========================
async function verifyToken(c: any) {
  // Получаем заголовок Authorization
  const authHeader = c.req.header("Authorization")

  // Проверяем наличие токена и формат Bearer
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null
  }

  // Извлекаем сам токен
  const token = authHeader.split(" ")[1]

  try {
    // Проверяем токен и декодируем payload
    const payload = await verify(
      token,
      process.env.JWT_SECRET!,
      "HS256"
    )

    return payload
  } catch {
    // Если токен невалидный
    return null
  }
}

// Тип payload (необязательно, но полезно для TypeScript)
interface JWTPayload {
  userId: string
  email: string
}

// ==========================
// GET /me
// ==========================
// Получить текущего пользователя по токену
auth.get("/me", async (c) => {
  // Проверяем токен
  const payload = await verifyToken(c)

  // Если нет токена или он неверный
  if (!payload) {
    return c.json({ error: "Unauthorized" }, 401)
  }

  // Ищем пользователя в базе по ID из токена
  const user = await prisma.user.findUnique({
    where: { id: payload.userId as string }
  })

  // Если пользователь не найден
  if (!user) {
    return c.json({ error: "User not found" }, 404)
  }

  // Возвращаем пользователя
  return c.json({ user })
})