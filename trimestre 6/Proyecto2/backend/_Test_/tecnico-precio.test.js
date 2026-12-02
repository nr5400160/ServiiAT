import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.JWT_TOKEN = 'clave-solo-para-pruebas';
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.VITE_SUPABASE_API_KEY = 'clave-falsa-de-prueba';

const respuestasSupabase = [];

const crearConsulta = () => {
  const consulta = {};

  for (const metodo of [
    'select',
    'eq',
    'order',
    'in',
    'update',
    'insert',
    'upsert',
    'is'
  ]) {
    consulta[metodo] = jest.fn(() => consulta);
  }

  consulta.maybeSingle = jest.fn(() =>
    Promise.resolve(respuestasSupabase.shift())
  );
  consulta.single = jest.fn(() =>
    Promise.resolve(respuestasSupabase.shift())
  );
  consulta.then = (resolve, reject) =>
    Promise.resolve(respuestasSupabase.shift()).then(resolve, reject);

  return consulta;
};

const supabaseFalso = {
  from: jest.fn(() => crearConsulta())
};

jest.unstable_mockModule('../config/supabase.js', () => ({
  supabase: supabaseFalso
}));

const { default: app } = await import('../server.js');

describe('Guardar precio del técnico', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('guarda un precio válido para una solicitud en proceso', async () => {
    respuestasSupabase.push(
      {
        data: {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 2,
          estado: { nombre_estado: 'En proceso' }
        },
        error: null
      },
      { data: null, error: null },
      {
        data: { id_orden_servicio: 90, precio_servicio: 125000 },
        error: null
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.precio_servicio).toBe(125000);
    expect(supabaseFalso.from).toHaveBeenCalledTimes(3);
  });

  it('rechaza cotizar una solicitud pendiente', async () => {
    respuestasSupabase.push({
      data: {
        id_solicitud: 42,
        fecha_solicitud: '2026-12-01',
        hora_servicio: '10:00:00',
        id_estado_solicitud: 1,
        estado: { nombre_estado: 'Pendiente' }
      },
      error: null
    });

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(409);
    expect(respuesta.body.error).toBe(
      'El técnico solo puede cotizar un servicio en proceso o finalizado.'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

  it('rechaza cotizar un trabajo asignado a otro técnico', async () => {
    respuestasSupabase.push(
      {
        data: {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 2,
          estado: { nombre_estado: 'En proceso' }
        },
        error: null
      },
      {
        data: {
          id_orden_servicio: 90,
          precio_servicio: 0,
          usuario_id_tecnico: 999
        },
        error: null
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error).toBe(
      'Este trabajo está asignado a otro técnico.'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(2);
  });
});