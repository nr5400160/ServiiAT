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

describe('Decisiones del administrador sobre solicitudes', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('aprueba la solicitud y la asigna a un técnico válido', async () => {
    respuestasSupabase.push(
      {
        data: {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 1,
          estado: { nombre_estado: 'Pendiente' }
        },
        error: null
      },
      { data: null, error: null },
      { data: { id_usuario: 25, id_roles: 2 }, error: null },
      { data: null, error: null }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'aprobar', id_tecnico: 25 });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.solicitud.id_solicitud).toBe(42);
    expect(respuesta.body.solicitud.id_tecnico_asignado).toBe(25);
    expect(supabaseFalso.from).toHaveBeenCalledTimes(4);
  });

  it('rechaza resolver una solicitud que ya no está pendiente', async () => {
    respuestasSupabase.push({
      data: {
        id_solicitud: 42,
        fecha_solicitud: '2026-12-01',
        hora_servicio: '10:00:00',
        id_estado_solicitud: 2,
        estado: { nombre_estado: 'En proceso' }
      },
      error: null
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'aprobar', id_tecnico: 25 });

    expect(respuesta.status).toBe(409);
    expect(respuesta.body.error).toBe(
      'Solo se pueden resolver solicitudes pendientes.'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

  it('devuelve 404 cuando la solicitud no existe', async () => {
    respuestasSupabase.push({ data: null, error: null });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/999/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'rechazar' });

    expect(respuesta.status).toBe(404);
    expect(respuesta.body.error).toBe('No se encontró la solicitud.');
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

  it('rechaza una solicitud pendiente y la marca como Cancelado', async () => {
    respuestasSupabase.push(
      {
        data: {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 1,
          estado: { nombre_estado: 'Pendiente' }
        },
        error: null
      },
      { data: null, error: null },
      { data: { id_estado: 4 }, error: null },
      { data: { id_solicitud: 42 }, error: null }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'rechazar' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.solicitud.nombre_estado).toBe('Cancelado');
    expect(supabaseFalso.from).toHaveBeenCalledTimes(4);
  });
});