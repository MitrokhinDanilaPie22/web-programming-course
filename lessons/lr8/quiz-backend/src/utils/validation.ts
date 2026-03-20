// Импорт библиотеки Zod для валидации данных
import { z } from "zod";


// ==========================
// GitHub OAuth
// ==========================

// Ожидаем объект с code (из GitHub OAuth)
export const githubCodeSchema = z.object({
  code: z.string().min(1, "Code is required"), // обязательная строка
});


// ==========================
// Создание сессии
// ==========================

// categoryId — опциональный (можно создать сессию без категории)
export const createSessionSchema = z.object({
  categoryId: z.string().optional(),
});


// ==========================
// Ответ пользователя
// ==========================

export const answerSchema = z.object({
  // ID вопроса обязателен
  questionId: z.string().min(1, "questionId is required"),

  // Ответ — массив строк (например: ["A", "B"])
  userAnswer: z
    .array(z.string())
    .min(1, "userAnswer must not be empty"), // хотя бы один вариант
});


// ==========================
// Создание вопроса
// ==========================

export const questionSchema = z.object({
  // Текст вопроса
  text: z.string().min(1),

  // Тип вопроса
  type: z.enum(["single-select", "multiple-select", "essay"]),

  // Категория
  categoryId: z.string().min(1),

  // Правильный ответ:
  // - для select → массив строк
  // - для essay → может отсутствовать или быть null
  correctAnswer: z.array(z.string()).optional().nullable(),

  // Баллы за вопрос (по умолчанию 1)
  points: z.number().min(1).default(1),
});


// ==========================
// Обновление вопроса
// ==========================

// Все поля optional → можно обновлять частично
export const updateQuestionSchema = z.object({
  text: z.string().min(1).optional(),
  type: z.enum(["single-select", "multiple-select", "essay"]).optional(),
  categoryId: z.string().min(1).optional(),
  correctAnswer: z.array(z.string()).optional().nullable(),
  points: z.number().min(1).optional(),
});


// ==========================
// Оценка эссе
// ==========================

export const gradeSchema = z.object({
  grades: z.array(
    z.object({
      criterion: z.string(),     // критерий (например "логика")
      points: z.number().min(0), // баллы >= 0
    })
  ),

  // Комментарий опциональный
  comment: z.string().optional(),
});


// ==========================
// Категории
// ==========================

export const categorySchema = z.object({
  name: z.string().min(1),

  // slug:
  // - только маленькие буквы
  // - цифры
  // - дефисы
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, "slug must be lowercase with hyphens"),
});


// ==========================
// Пагинация
// ==========================

export const paginationSchema = z.object({
  // z.coerce.number() → автоматически преобразует string → number
  page: z.coerce.number().min(1).default(1),

  // максимум 100 записей за запрос
  limit: z.coerce.number().min(1).max(100).default(20),
});


// ==========================
// Преобразование в Prisma формат
// ==========================

export function toPrismaPage(pagination: { page: number; limit: number }) {
  return {
    // сколько пропустить
    skip: (pagination.page - 1) * pagination.limit,

    // сколько взять
    take: pagination.limit,
  };
}