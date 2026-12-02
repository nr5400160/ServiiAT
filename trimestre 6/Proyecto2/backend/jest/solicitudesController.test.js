import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';

const mockFrom = jest.fn();

jest.unstable_mockModule('../config/supabase.js', () => ({
  supabase: {
    from: mockFrom,
  },
}));

const { crearSolicitud } = await import('../controllers/solicitudesController.js');

const crearRespuestaFalsa = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de solicitudes - solicitudesController', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    mockFrom.mockReset();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('crearSolicitud debe devolver 400 si la hora no tiene formato AM/PM válido o pasa de 12', async () => {
    const res1 = crearRespuestaFalsa();
    await crearSolicitud({ body: { hora_servicio: '15:00' } }, res1);
    expect(res1.status).toHaveBeenCalledWith(400);

    const res2 = crearRespuestaFalsa();
    await crearSolicitud({ body: { hora_servicio: '13:30 PM' } }, res2);
    expect(res2.status).toHaveBeenCalledWith(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  test('crearSolicitud debe convertir correctamente hora PM a 24h y guardar equipo y solicitud', async () => {
    const mockInsertSolicitud = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: [{ id_solicitud: 120 }], error: null }),
    });

    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 3 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_estado: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'equipo') {
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({ data: [{ id_equipo: 99 }], error: null }),
          }),
        };
      }
      if (tabla === 'solicitud') {
        return { insert: mockInsertSolicitud };
      }
    });

    const req = {
      body: {
        equipo: 'Lavadora',
        modelo: 'LG-2024',
        categoria: 'Electrodomésticos',
        fecha: '2026-11-25',
        descripcion: 'No centrifuga',
        direccion: 'Calle 50 # 10-20',
        id_cliente: 12,
        hora_servicio: '02:30 PM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    // Verificamos que "02:30 PM" se convirtió en "14:30:00" y vinculó el equipo 99
    const solicitudInsertada = mockInsertSolicitud.mock.calls[0][0][0];
    expect(solicitudInsertada.hora_servicio).toBe('14:30:00');
    expect(solicitudInsertada.id_equipo).toBe(99);
    expect(solicitudInsertada.usuario_id_cliente).toBe(12);

    expect(res.json).toHaveBeenCalledWith({
      mensaje: '¡Solicitud y equipo guardados en Supabase con éxito!',
      id_solicitud: 120,
    });
  });

  test('crearSolicitud debe convertir 12:00 AM a 00:00:00', async () => {
    const mockInsertSolicitud = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: [{ id_solicitud: 121 }], error: null }),
    });

    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_estado: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'equipo') {
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({ data: [{ id_equipo: 100 }], error: null }),
          }),
        };
      }
      if (tabla === 'solicitud') {
        return { insert: mockInsertSolicitud };
      }
    });

    const req = {
      body: {
        equipo: 'Nevera',
        categoria: 'Refrigeración',
        fecha: '2026-11-26',
        descripcion: 'No enfría',
        direccion: 'Cra 7 # 40-10',
        id_cliente: 12,
        hora_servicio: '12:00 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(mockInsertSolicitud.mock.calls[0][0][0].hora_servicio).toBe('00:00:00');
  });

  test('crearSolicitud debe devolver 500 si la categoría no existe en Supabase', async () => {
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } }),
        }),
      }),
    });

   const req = {
      body: {
        equipo: 'Nevera',
        categoria: 'Inexistente',
        fecha: '2026-11-27',
        descripcion: 'No enfría',
        direccion: 'Calle 50 # 10-20',
        id_cliente: 12,
        hora_servicio: '09:00 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Categoría no encontrada' });
  });



  test('crearSolicitud debe convertir 12:00 PM a 12:00:00 y asignar "N/A" si no llega modelo', async () => {
    const mockInsertEquipo = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: [{ id_equipo: 101 }], error: null }),
    });
    const mockInsertSolicitud = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: [{ id_solicitud: 122 }], error: null }),
    });

    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 2 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_estado: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'equipo') return { insert: mockInsertEquipo };
      if (tabla === 'solicitud') return { insert: mockInsertSolicitud };
    });

   const req = {
      body: {
        equipo: 'Nevera',
        categoria: 'Inexistente',
        fecha: '2026-11-27',
        descripcion: 'No enfría',
        direccion: 'Calle 50 # 10-20',
        id_cliente: 12,
        hora_servicio: '09:00 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(mockInsertEquipo.mock.calls[0][0][0].modelo_equipo).toBe('N/A');
    expect(mockInsertSolicitud.mock.calls[0][0][0].hora_servicio).toBe('09:00:00');
  });

  test('crearSolicitud debe devolver 500 si el estado "Pendiente" no existe en Supabase', async () => {
    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'No rows' } }),
            }),
          }),
        };
      }
    });

    const req = {
      body: {
        equipo: 'Horno',
        categoria: 'Cocina',
        fecha: '2026-11-27',
        descripcion: 'No calienta',
        direccion: 'Cra 15 # 20-10',
        id_cliente: 12,
        hora_servicio: '10:00 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Estado no encontrado' });
  });

  test('crearSolicitud debe devolver 500 si falla la inserción del equipo en Supabase', async () => {
    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_estado: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'equipo') {
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'Error al registrar equipo' },
            }),
          }),
        };
      }
    });

    const req = {
      body: {
        equipo: 'Freidora',
        categoria: 'Cocina',
        fecha: '2026-11-27',
        descripcion: 'Cortocircuito',
        direccion: 'Calle 100 # 12-45',
        id_cliente: 12,
        hora_servicio: '11:00 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Error al registrar equipo' });
  });

  test('crearSolicitud debe devolver 500 si falla la inserción de la solicitud en Supabase', async () => {
    mockFrom.mockImplementation((tabla) => {
      if (tabla === 'categoria_equipo') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_categoria_equipo: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'estado') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id_estado: 1 }, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'equipo') {
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({ data: [{ id_equipo: 55 }], error: null }),
          }),
        };
      }
      if (tabla === 'solicitud') {
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'Error al insertar solicitud' },
            }),
          }),
        };
      }
    });

    const req = {
      body: {
        equipo: 'Estufa',
        categoria: 'Cocina',
        fecha: '2026-11-27',
        descripcion: 'Fuga en quemador',
        direccion: 'Av 68 # 30-15',
        id_cliente: 12,
        hora_servicio: '04:15 PM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Error al insertar solicitud' });
  });



  test('debe responder 400 si los minutos de hora_servicio superan 59 (ej. "10:75 AM")', async () => {
    const req = {
      body: {
        equipo: 'Nevera',
        categoria: 'Refrigeración',
        fecha: '2026-11-28',
        descripcion: 'Ruido extraño',
        direccion: 'Calle 50 # 10-20',
        id_cliente: 12,
        hora_servicio: '10:75 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  test('debe responder 400 si faltan campos obligatorios (equipo, dirección o id_cliente)', async () => {
    const req = {
      body: {
        categoria: 'Refrigeración',
        fecha: '2026-11-28',
        hora_servicio: '09:30 AM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  test('debe responder 400 si la fecha no tiene formato válido YYYY-MM-DD', async () => {
    const req = {
      body: {
        equipo: 'Lavadora',
        categoria: 'Electrodomésticos',
        fecha: '99/99/2026',
        descripcion: 'No drena el agua',
        direccion: 'Calle 50 # 10-20',
        id_cliente: 12,
        hora_servicio: '02:00 PM',
      },
    };
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  test('debe responder 400 sin lanzar excepción no controlada si req.body es undefined', async () => {
    const req = {};
    const res = crearRespuestaFalsa();

    await crearSolicitud(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});