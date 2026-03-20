// Импорт сервиса подсчёта баллов
import { scoringService } from "./scoringService.js"

// Prisma клиент
import { prisma } from "../lib/prisma.js"
import type { Prisma } from "../generated/prisma/index.js"


// ==========================
// Кастомные ошибки (для удобной обработки в контроллерах)
// ==========================
export class SessionNotFoundError extends Error {
  constructor() { super("Session not found"); }
}

export class SessionExpiredError extends Error {
  constructor() { super("Session has expired"); }
}

export class SessionAlreadyCompletedError extends Error {
  constructor() { super("Session already completed"); }
}

export class QuestionNotFoundError extends Error {
  constructor() { super("Question not found"); }
}

export class DuplicateAnswerError extends Error {
  constructor() { super("Answer already submitted for this question"); }
}


// ==========================
// Основной сервис работы с сессиями
// ==========================
export class SessionService {

  // ==========================
  // Создание новой сессии
  // ==========================
  async createSession(userId: string) {
    // Сессия живёт 1 час
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000)

    // Создаём запись в БД
    return await prisma.session.create({
      data: { userId, expiresAt },
    })
  }


  // ==========================
  // Получение сессии (с ответами)
  // ==========================
  async getSession(sessionId: string, userId: string) {

    const session = await prisma.session.findUnique({
      where: { id: sessionId },

      // Подтягиваем ответы и вопросы
      include: {
        answers: {
          include: {
            question: {
              select: {
                id: true,
                text: true,
                type: true,
                points: true
              },
            },
          },
        },
      },
    })

    // Проверка:
    // - сессия существует
    // - принадлежит пользователю
    if (!session || session.userId !== userId) {
      throw new SessionNotFoundError()
    }

    return session
  }


  // ==========================
  // Отправка ответа на вопрос
  // ==========================
  async submitAnswer(
    sessionId: string,
    questionId: string,
    userAnswer: string[]
  ) {

    // Всё выполняется в транзакции
    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {

      // Получаем сессию
      const session = await tx.session.findUnique({
        where: { id: sessionId }
      })

      if (!session) throw new SessionNotFoundError()

      // Проверка статуса
      if (session.status !== "in_progress") {
        throw new SessionAlreadyCompletedError()
      }

      // Проверка времени
      if (session.expiresAt < new Date()) {
        throw new SessionExpiredError()
      }

      // Получаем вопрос
      const question = await tx.question.findUnique({
        where: { id: questionId }
      })

      if (!question) throw new QuestionNotFoundError()

      // Переменные для результата
      let score: number | null = null
      let isCorrect: boolean | null = null

      // ==========================
      // Логика оценки ответа
      // ==========================

      // SINGLE SELECT
      if (question.type === "single-select" && question.correctAnswer) {

        const correct = JSON.parse(question.correctAnswer) as string[]

        // сравниваем первый вариант
        isCorrect = correct[0] === userAnswer[0]

        score = isCorrect ? question.points : 0
      }

      // MULTIPLE SELECT
      else if (question.type === "multiple-select" && question.correctAnswer) {

        const correct = JSON.parse(question.correctAnswer) as string[]

        // считаем через scoringService
        score = scoringService.scoreMultipleSelect(correct, userAnswer)

        // считаем полностью правильным, если максимум
        isCorrect = score === question.points
      }

      // ==========================
      // Сохраняем ответ
      // ==========================

      const answer = await tx.answer.upsert({
        where: {
          sessionId_questionId: { sessionId, questionId }
        },

        // если ответа ещё нет → создаём
        create: {
          sessionId,
          questionId,
          userAnswer: JSON.stringify(userAnswer),
          score,
          isCorrect
        },

        // если уже есть → обновляем (перезапись)
        update: {
          userAnswer: JSON.stringify(userAnswer),
          score,
          isCorrect
        },
      })

      return answer
    })
  }


  // ==========================
  // Завершение сессии
  // ==========================
  async submitSession(sessionId: string) {

    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {

      // Получаем сессию с ответами
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { answers: true },
      })

      if (!session) throw new SessionNotFoundError()

      if (session.status !== "in_progress") {
        throw new SessionAlreadyCompletedError()
      }

      if (session.expiresAt < new Date()) {
        throw new SessionExpiredError()
      }

      // ==========================
      // Подсчёт итогового балла
      // ==========================
      const score = session.answers
        // берём только оценённые ответы
        .filter((a: { score: number | null }) => a.score !== null)

        // суммируем
        .reduce(
          (sum: number, a: { score: number | null }) =>
            sum + (a.score ?? 0),
          0
        )

      // Обновляем сессию
      return await tx.session.update({
        where: { id: sessionId },
        data: {
          status: "completed",
          score,
          completedAt: new Date()
        },
      })
    })
  }
}

// Singleton экземпляр
export const sessionService = new SessionService()