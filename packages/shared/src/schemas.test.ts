import { describe, expect, it } from 'vitest';
import {
  customerResponseSchema,
  idParamSchema,
  loginSchema,
  noAnswerDecisionSchema,
  PAUSE_COMMENT_MAX_LENGTH,
  pauseOrderSchema,
  expertDecisionSchema,
  reportShortageSchema,
  updatePickedQuantitySchema,
} from './schemas.ts';

describe('loginSchema', () => {
  it('quita los espacios del usuario', () => {
    expect(loginSchema.parse({ username: '  picker1 ', password: 'x' }).username).toBe('picker1');
  });

  it('rechaza un usuario vacío con un mensaje en español', () => {
    const result = loginSchema.safeParse({ username: '   ', password: 'x' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Ingresa tu usuario');
  });
});

describe('idParamSchema', () => {
  it('convierte el texto de la URL en número', () => {
    expect(idParamSchema.parse('12')).toBe(12);
  });

  it('rechaza ids que no son enteros positivos', () => {
    expect(idParamSchema.safeParse('abc').success).toBe(false);
    expect(idParamSchema.safeParse('0').success).toBe(false);
    expect(idParamSchema.safeParse('1.5').success).toBe(false);
  });
});

function isValidQuantityChange(pickedQuantity: number, previousPickedQuantity = 0): boolean {
  return updatePickedQuantitySchema.safeParse({ previousPickedQuantity, pickedQuantity }).success;
}

describe('updatePickedQuantitySchema', () => {
  it('acepta cero y cantidades positivas', () => {
    expect(isValidQuantityChange(0, 1)).toBe(true);
    expect(isValidQuantityChange(3)).toBe(true);
  });

  it('rechaza cantidades negativas o con decimales', () => {
    expect(isValidQuantityChange(-1)).toBe(false);
    expect(isValidQuantityChange(1.5)).toBe(false);
  });

  it('exige la cantidad que el picker veía', () => {
    expect(updatePickedQuantitySchema.safeParse({ pickedQuantity: 1 }).success).toBe(false);
  });
});

describe('pauseOrderSchema', () => {
  it('acepta un motivo de la lista sin comentario', () => {
    expect(pauseOrderSchema.parse({ orderId: 1, reason: 'pre_picking' })).toEqual({
      orderId: 1,
      reason: 'pre_picking',
    });
  });

  it('trata un comentario en blanco como si no hubiera comentario', () => {
    expect(pauseOrderSchema.parse({ orderId: 1, reason: 'other', comment: '   ' }).comment).toBe(
      undefined,
    );
  });

  it('rechaza un motivo que no está en la lista', () => {
    const result = pauseOrderSchema.safeParse({ orderId: 1, reason: 'cansado' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Elige el motivo de la pausa');
  });

  it('rechaza un comentario demasiado largo', () => {
    const comment = 'x'.repeat(PAUSE_COMMENT_MAX_LENGTH + 1);
    expect(pauseOrderSchema.safeParse({ orderId: 1, reason: 'other', comment }).success).toBe(
      false,
    );
  });
});

describe('reportShortageSchema', () => {
  it('acepta los motivos de la lista', () => {
    expect(reportShortageSchema.parse({ reason: 'expired_or_damaged' })).toEqual({
      reason: 'expired_or_damaged',
    });
  });

  it('rechaza un motivo que no está en la lista', () => {
    const result = reportShortageSchema.safeParse({ reason: 'perdido' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Elige por qué falta el producto');
  });
});

const ROUND = { lastEventId: 3, shownDiagnosis: 'real_shortage' } as const;

describe('expertDecisionSchema', () => {
  it('acepta una decisión sin comentario', () => {
    expect(expertDecisionSchema.parse({ decision: 'continue_search', ...ROUND })).toEqual({
      decision: 'continue_search',
      ...ROUND,
      comment: null,
    });
  });

  it('recorta el comentario y lo deja en null si queda vacío', () => {
    expect(
      expertDecisionSchema.parse({
        decision: 'authorize_call',
        ...ROUND,
        comment: '  Revisa la paleta  ',
      }),
    ).toEqual({ decision: 'authorize_call', ...ROUND, comment: 'Revisa la paleta' });
    expect(
      expertDecisionSchema.parse({ decision: 'authorize_call', ...ROUND, comment: '   ' }).comment,
    ).toBe(null);
  });

  it('rechaza una decisión desconocida o un comentario muy largo', () => {
    expect(expertDecisionSchema.safeParse({ decision: 'omit', ...ROUND }).success).toBe(false);
    expect(
      expertDecisionSchema.safeParse({
        decision: 'continue_search',
        ...ROUND,
        comment: 'x'.repeat(201),
      }).success,
    ).toBe(false);
  });

  it('exige la ronda y el diagnóstico que vio el experto', () => {
    expect(expertDecisionSchema.safeParse({ decision: 'continue_search' }).success).toBe(false);
  });
});

describe('customerResponseSchema', () => {
  const newProduct = { productCode: ' 7750001 ', quantity: 2 };

  it('acepta una respuesta sin producto nuevo', () => {
    expect(
      customerResponseSchema.parse({ response: 'omit', lastEventId: 4, shownPickedQuantity: 2 }),
    ).toEqual({
      response: 'omit',
      lastEventId: 4,
      shownPickedQuantity: 2,
      newProduct: null,
    });
  });

  it('exige el producto nuevo al sustituir y limpia su código', () => {
    expect(
      customerResponseSchema.safeParse({
        response: 'substitute',
        lastEventId: 4,
        shownPickedQuantity: 2,
      }).success,
    ).toBe(false);
    expect(
      customerResponseSchema.parse({
        response: 'substitute',
        lastEventId: 4,
        shownPickedQuantity: 2,
        newProduct,
      }).newProduct,
    ).toEqual({ productCode: '7750001', quantity: 2 });
  });

  it('rechaza un producto nuevo en las respuestas que no lo llevan', () => {
    const input = { response: 'cancel_order', lastEventId: 4, shownPickedQuantity: 2, newProduct };
    expect(customerResponseSchema.safeParse(input).success).toBe(false);
  });

  it('exige las unidades recogidas que se informaron al cliente', () => {
    expect(customerResponseSchema.safeParse({ response: 'omit', lastEventId: 4 }).success).toBe(
      false,
    );
  });

  it('rechaza cantidades fuera de rango', () => {
    for (const quantity of [0, 1.5, 100]) {
      const input = {
        response: 'add_product',
        lastEventId: 4,
        shownPickedQuantity: 2,
        newProduct: { productCode: 'A-1', quantity },
      };
      expect(customerResponseSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe('noAnswerDecisionSchema', () => {
  it('acepta omitir o seguir esperando, con comentario opcional', () => {
    expect(noAnswerDecisionSchema.parse({ decision: 'keep_waiting', lastEventId: 3 })).toEqual({
      decision: 'keep_waiting',
      lastEventId: 3,
      comment: null,
    });
    expect(
      noAnswerDecisionSchema.parse({ decision: 'authorize_omit', lastEventId: 3, comment: ' Ok ' })
        .comment,
    ).toBe('Ok');
  });

  it('rechaza las decisiones de la evaluación del experto', () => {
    const input = { decision: 'authorize_call', lastEventId: 3 };
    expect(noAnswerDecisionSchema.safeParse(input).success).toBe(false);
  });
});
