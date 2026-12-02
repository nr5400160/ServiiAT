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

describe('Solicitudes para el administrador', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('devuelve las solicitudes registradas', async () => {
    respuestasSupabase.push(
      {
        data: [{
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '09:00:00',
          descripcion: 'La nevera no enfría',
          direccion_servicio: 'Calle 10',
          id_estado_solicitud: 1,
          estado: { nombre_estado: 'Pendiente' },
          equipo: { nombre_equipo: 'Nevera', marca_equipo: 'LG' },
          usuario: {
            nombre_1: 'Ana',
            apellido_1: 'Pérez',
            correo_electronico: { direccion_email: 'ana@example.test' }
          }
        }],
        error: null
      },
      { data: [], error: null }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].id_solicitud).toBe(42);
    expect(respuesta.body[0].nombre_estado).toBe('Pendiente');
    expect(respuesta.body[0].email).toBe('ana@example.test');
    expect(respuesta.body[0].id_tecnico_asignado).toBeNull();
    expect(supabaseFalso.from).toHaveBeenCalledTimes(2);
  });

  it('devuelve 500 si falla la consulta de solicitudes', async () => {
    respuestasSupabase.push({
      data: null,
      error: { message: 'Fallo simulado de Supabase' }
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al obtener solicitudes');
    expect(respuesta.body.detalle).toBe('Fallo simulado de Supabase');
  });
});