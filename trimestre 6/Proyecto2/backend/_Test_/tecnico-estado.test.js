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

describe('Cambios de estado del técnico', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('acepta un trabajo pendiente que está asignado al técnico', async () => {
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
      {
        data: { id_orden_servicio: 90, usuario_id_tecnico: 123 },
        error: null
      },
      { data: { id_estado: 2 }, error: null },
      { data: null, error: null },
      {
        data: {
          id_solicitud: 42,
          estado: { nombre_estado: 'En proceso' }
        },
        error: null
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/estado')
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre_estado: 'En proceso' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.solicitud.estado.nombre_estado).toBe('En proceso');
    expect(supabaseFalso.from).toHaveBeenCalledTimes(5);
  });

  it('rechaza cambiar el estado si el trabajo no está asignado', async () => {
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
      { data: null, error: null }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/estado')
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre_estado: 'En proceso' });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error).toBe(
      'Esta solicitud aún no ha sido asignada por el administrador.'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(2);
  });
});