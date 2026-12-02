import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.JWT_TOKEN = 'clave-solo-para-pruebas';
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.VITE_SUPABASE_API_KEY = 'clave-falsa-de-prueba';

const respuestasSupabase = [];

const crearConsulta = () => {
  const consulta = {};

  for (const metodo of ['select', 'eq', 'order', 'in', 'update', 'insert', 'upsert', 'is']) {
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

describe('Solicitudes asignadas al técnico', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('devuelve los trabajos asignados al técnico', async () => {
    respuestasSupabase.push(
      {
        data: [{
          id_orden_servicio: 501,
          id_solicitud: 42,
          precio_servicio: 125000,
          usuario_id_tecnico: 123
        }],
        error: null
      },
      {
        data: [{
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          descripcion: 'La nevera no enfría',
          direccion_servicio: 'Calle 10',
          id_estado_solicitud: 2,
          estado: { nombre_estado: 'En proceso' },
          equipo: { nombre_equipo: 'Nevera', marca_equipo: 'LG' },
          usuario: { nombre_1: 'Ana', apellido_1: 'Pérez' }
        }],
        error: null
      },
      {
        data: [{ id_orden_servicio: 501 }],
        error: null
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].id_solicitud).toBe(42);
    expect(respuesta.body[0].nombre_equipo).toBe('Nevera');
    expect(respuesta.body[0].precio_servicio).toBe(125000);
    expect(respuesta.body[0].pagado).toBe(true);
    expect(supabaseFalso.from).toHaveBeenCalledTimes(3);
  });

  it('devuelve una lista vacía si el técnico no tiene trabajos', async () => {
    respuestasSupabase.push({ data: [], error: null });

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([]);
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

  it('devuelve 500 si falla la consulta de trabajos', async () => {
    respuestasSupabase.push({
      data: null,
      error: { message: 'Fallo simulado de Supabase' }
    });

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al obtener solicitudes');
    expect(respuesta.body.detalle).toBe('Fallo simulado de Supabase');
  });
});