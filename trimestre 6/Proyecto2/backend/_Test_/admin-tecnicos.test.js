import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.JWT_TOKEN = 'clave-solo-para-pruebas';
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.VITE_SUPABASE_API_KEY = 'clave-falsa-de-prueba';

const respuestasSupabase = [];

const crearConsulta = () => {
  const consulta = {};

  for (const metodo of ['select', 'eq', 'order', 'in']) {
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

describe('Lista de técnicos para el administrador', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  it('devuelve los técnicos registrados', async () => {
    respuestasSupabase.push({
      data: [
        { id_usuario: 25, nombre_1: 'Laura', apellido_1: 'Pérez' },
        { id_usuario: 26, nombre_1: null, apellido_1: null }
      ],
      error: null
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/tecnicos')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      { id_usuario: 25, nombre: 'Laura Pérez' },
      { id_usuario: 26, nombre: 'Técnico' }
    ]);
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

  it('devuelve 500 si falla la consulta de técnicos', async () => {
    respuestasSupabase.push({
      data: null,
      error: { message: 'Fallo simulado de Supabase' }
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/tecnicos')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe(
      'No se pudo cargar la lista de técnicos.'
    );
  });
});