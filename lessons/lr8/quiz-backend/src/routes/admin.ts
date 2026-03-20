// Импорт зависимостей
import { Hono } from 'hono'
import { adminMiddleware } from '../middleware/admin.js'
import { prisma } from '../lib/prisma.js'
import {
  questionSchema,
  updateQuestionSchema,
  gradeSchema,
  paginationSchema,
  toPrismaPage,
} from '../utils/validation.js'
import { scoringService } from '../services/scoringService.js'
import type { EssayGrade, RubricItem } from '../services/scoringService.js'

// Создаём роутер для админки
const admin = new Hono()

// Подключаем middleware — теперь ВСЕ роуты требуют admin-доступ
admin.use('*', adminMiddleware)

// Получение userId из JWT (кладётся middleware)
function getUserId(c: Parameters<typeof adminMiddleware>[0]): string {
  const payload = c.get('jwtPayload') as { userId: string }
  return payload.userId
}

// ==========================
// GET /questions
// Получить список вопросов (с пагинацией и фильтрацией)
// ==========================
admin.get('/questions', async c => {
  // Валидируем пагинацию
  const pagination = paginationSchema.safeParse({
    page: c.req.query('page'),
    limit: c.req.query('limit'),
  })

  // Преобразуем в skip/take для Prisma
  const { skip, take } = pagination.success
    ? toPrismaPage(pagination.data)
    : { skip: 0, take: 20 }

  // Фильтры
  const categoryId = c.req.query('categoryId')
  const type = c.req.query('type')

  const where = {
    ...(categoryId ? { categoryId } : {}),
    ...(type ? { type } : {}),
  }

  // Получаем список + общее количество
  const [questions, total] = await Promise.all([
    prisma.question.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        text: true,
        type: true,
        points: true,
        correctAnswer: true,
        createdAt: true,
        updatedAt: true,
        category: {
          select: { id: true, name: true, slug: true },
        },
        _count: {
          select: { answers: true },
        },
      },
    }),
    prisma.question.count({ where }),
  ])

  // Возвращаем данные + мета пагинации
  return c.json({
    questions,
    pagination: {
      total,
      page: pagination.success ? pagination.data.page : 1,
      limit: take,
      pages: Math.ceil(total / take),
    },
  })
})

// ==========================
// POST /questions
// Создание нового вопроса
// ==========================
admin.post('/questions', async c => {
  let body: unknown

  // Парсим JSON
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400)
  }

  // Валидация
  const parsed = questionSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
      400,
    )
  }

  const { text, type, categoryId, correctAnswer, points } = parsed.data

  // Проверка категории
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  })
  if (!category) {
    return c.json({ error: `Category "${categoryId}" not found` }, 404)
  }

  // Создание вопроса
  const question = await prisma.question.create({
    data: {
      text,
      type,
      categoryId,
      correctAnswer: correctAnswer
        ? JSON.stringify(correctAnswer) // сохраняем как JSON
        : null,
      points,
    },
    select: {
      id: true,
      text: true,
      type: true,
      points: true,
      correctAnswer: true,
      createdAt: true,
      updatedAt: true,
      category: { select: { id: true, name: true, slug: true } },
    },
  })

  return c.json({ question }, 201)
})

// ==========================
// PUT /questions/:id
// Обновление вопроса
// ==========================
admin.put('/questions/:id', async c => {
  const questionId = c.req.param('id')

  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400)
  }

  const parsed = updateQuestionSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
      400,
    )
  }

  // Проверяем существование вопроса
  const existing = await prisma.question.findUnique({
    where: { id: questionId },
    select: { id: true },
  })
  if (!existing) {
    return c.json({ error: `Question "${questionId}" not found` }, 404)
  }

  // Проверка новой категории (если меняется)
  if (parsed.data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: parsed.data.categoryId },
    })
    if (!category) {
      return c.json(
        { error: `Category "${parsed.data.categoryId}" not found` },
        404,
      )
    }
  }

  // Обновление только переданных полей
  const question = await prisma.question.update({
    where: { id: questionId },
    data: {
      ...(parsed.data.text !== undefined && { text: parsed.data.text }),
      ...(parsed.data.type !== undefined && { type: parsed.data.type }),
      ...(parsed.data.categoryId !== undefined && {
        categoryId: parsed.data.categoryId,
      }),
      ...(parsed.data.correctAnswer !== undefined && {
        correctAnswer:
          parsed.data.correctAnswer != null
            ? JSON.stringify(parsed.data.correctAnswer)
            : null,
      }),
      ...(parsed.data.points !== undefined && {
        points: parsed.data.points,
      }),
    },
  })

  return c.json({ question })
})

// ==========================
// DELETE /questions/:id
// ==========================
admin.delete('/questions/:id', async c => {
  const questionId = c.req.param('id')

  const existing = await prisma.question.findUnique({
    where: { id: questionId },
  })
  if (!existing) {
    return c.json({ error: `Question "${questionId}" not found` }, 404)
  }

  await prisma.question.delete({ where: { id: questionId } })

  return c.json({ message: 'Question deleted successfully' })
})

// ==========================
// GET /answers/pending
// Неоценённые ответы (эссе)
// ==========================
admin.get('/answers/pending', async c => {
  const pagination = paginationSchema.safeParse({
    page: c.req.query('page'),
    limit: c.req.query('limit'),
  })

  const { skip, take } = pagination.success
    ? toPrismaPage(pagination.data)
    : { skip: 0, take: 20 }

  const where = {
    score: null, // ещё не оценён
    question: { type: 'essay' },
  }

  const [answers, total] = await Promise.all([
    prisma.answer.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.answer.count({ where }),
  ])

  return c.json({
    answers,
    pagination: {
      total,
      page: pagination.success ? pagination.data.page : 1,
      limit: take,
      pages: Math.ceil(total / take),
    },
  })
})

// ==========================
// POST /answers/:id/grade
// Оценка эссе
// ==========================
admin.post('/answers/:id/grade', async c => {
  const answerId = c.req.param('id')

  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400)
  }

  const parsed = gradeSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Validation failed' }, 400)
  }

  const { grades } = parsed.data

  // Транзакция — всё или ничего
  const result = await prisma.$transaction(async tx => {
    const answer = await tx.answer.findUnique({
      where: { id: answerId },
      include: { question: true },
    })

    if (!answer) return null

    // Проверяем тип
    if (answer.question.type !== 'essay') {
      throw new Error('Only essay answers can be graded')
    }

    // Формируем рубрику (критерии)
    const rubric: RubricItem[] = Array.isArray(answer.question.correctAnswer)
      ? (answer.question.correctAnswer as any)
      : grades.map(g => ({
          criterion: g.criterion,
          maxPoints: answer.question.points,
        }))

    const essayGrades: EssayGrade[] = grades.map(g => ({
      criterion: g.criterion,
      points: g.points,
    }))

    // Считаем баллы
    const raw = scoringService.scoreEssay(essayGrades, rubric)
    const maxScore = scoringService.maxEssayScore(rubric)

    const scaled =
      maxScore > 0
        ? Math.round((raw / maxScore) * answer.question.points * 100) / 100
        : 0

    // Обновляем ответ
    const updatedAnswer = await tx.answer.update({
      where: { id: answerId },
      data: {
        score: scaled,
        isCorrect: scaled >= answer.question.points,
      },
    })

    // Проверяем завершена ли вся сессия
    const sessionAnswers = await tx.answer.findMany({
      where: { sessionId: answer.sessionId },
    })

    const allGraded = sessionAnswers.every(a => a.score !== null)

    if (allGraded) {
      const totalScore = sessionAnswers.reduce(
        (sum, a) => sum + (a.score ?? 0),
        0,
      )

      await tx.session.update({
        where: { id: answer.sessionId },
        data: {
          score: Math.round(totalScore * 100) / 100,
          status: 'completed',
          completedAt: new Date(),
        },
      })
    }

    return updatedAnswer
  })

  if (!result) {
    return c.json({ error: `Answer "${answerId}" not found` }, 404)
  }

  return c.json({ answer: result })
})

// ==========================
// GET /students
// ==========================
admin.get('/students', async c => {
  const pagination = paginationSchema.safeParse({
    page: c.req.query('page'),
    limit: c.req.query('limit'),
  })

  const { skip, take } = pagination.success
    ? toPrismaPage(pagination.data)
    : { skip: 0, take: 20 }

  const [students, total] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'student' },
      skip,
      take,
    }),
    prisma.user.count({ where: { role: 'student' } }),
  ])

  return c.json({
    students,
    pagination: {
      total,
      page: pagination.success ? pagination.data.page : 1,
      limit: take,
      pages: Math.ceil(total / take),
    },
  })
})

export default admin