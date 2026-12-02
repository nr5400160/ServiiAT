import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals';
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

describe('Registro de personal por administrador', () => {
  beforeEach(() => {
    respuestasSupabase.length = 0;
    supabaseFalso.from.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('registra personal con un rol permitido', async () => {
    respuestasSupabase.push(
      { data: [{ id_usuario: 55 }], error: null },
      { data: null, error: null },
      { data: null, error: null },
      { data: null, error: null }
    );

    jest.spyOn(console, 'log').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .post('/api/admin/crear-usuario')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Gómez',
        apellido_2: '',
        tipo_documento: 'CC',
        documento: '123456789',
        fecha_nacimiento: '1995-03-10',
        email: 'laura@example.test',
        numero_tel: '3001234567',
        direccion_comp: 'Calle 1',
        rol: '2'
      });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.mensaje).toBe(
      'Usuario creado y credenciales generadas exitosamente.'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(4);
  });

  it('devuelve 500 si Supabase falla al crear el usuario', async () => {
    respuestasSupabase.push({
      data: null,
      error: { message: 'Fallo simulado al crear el usuario' }
    });

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .post('/api/admin/crear-usuario')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Gómez',
        apellido_2: '',
        tipo_documento: 'CC',
        documento: '123456789',
        fecha_nacimiento: '1995-03-10',
        email: 'laura@example.test',
        numero_tel: '3001234567',
        direccion_comp: 'Calle 1',
        rol: '2'
      });

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al registrar empleado');
    expect(respuesta.body.detalle).toBe(
      'Fallo simulado al crear el usuario'
    );
    expect(supabaseFalso.from).toHaveBeenCalledTimes(1);
  });

});