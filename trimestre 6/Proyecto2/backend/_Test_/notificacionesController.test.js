import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';

const mockSendMail = jest.fn();

jest.unstable_mockModule('../config/mailer.js', () => ({
  transporter: {
    sendMail: mockSendMail,
  },
}));

const { enviarNotificacion } = await import('../controllers/notificacionesController.js');

const crearRespuesta = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de notificaciones - notificacionesController', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    mockSendMail.mockReset();
    process.env.GMAIL_USER = 'soporte@ar-asistencia.com';
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('enviarNotificacion debe enviar correo verde con hora cuando el estado es "Aprobada y asignada"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-1' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Aprobada y asignada',
        fecha_solicitud: '2026-11-25',
        hora: '10:00 AM',
        descripcion: 'Falla de encendido',
        nombre_equipo: 'Nevera',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'soporte@ar-asistencia.com',
        to: 'carlos@correo.com',
        subject: 'AR Asistencia Técnica: Tu solicitud está Aprobada y asignada',
        html: expect.stringContaining('10:00 AM'),
      })
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ message: 'Alerta enviada a Gmail exitosamente' });
  });

  test('enviarNotificacion debe usar alerta roja (#e74c3c) cuando el estado es "Cancelado"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-2' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Cancelado',
        fecha_solicitud: '2026-11-25',
        hora: '03:00 PM',
        descripcion: 'Sin cobertura',
        nombre_equipo: 'Lavadora',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    const opcionesEnviadas = mockSendMail.mock.calls[0][0];
    expect(opcionesEnviadas.html).toContain('#e74c3c');
    expect(opcionesEnviadas.html).toContain('Tu solicitud fue rechazada');
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('enviarNotificacion debe usar el texto por defecto si llega un estado desconocido', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-3' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'OtroEstado',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: 'Hay una actualización en tu solicitud de servicio.',
      })
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('enviarNotificacion debe devolver 500 si Gmail falla al enviar el correo', async () => {
    mockSendMail.mockRejectedValue(new Error('SMTP connection timeout'));

    const req = {
      body: { nombreCliente: 'Carlos', email: 'carlos@correo.com', estado: 'Pendiente' },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Hubo un error al procesar el envío del correo',
    });
  });

  test('enviarNotificacion debe devolver 400 y no llamar a Gmail si el correo tiene formato inválido', async () => {
    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos-sin-arroba.com',
        estado: 'Pendiente',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'El correo electrónico es obligatorio y debe tener un formato válido',
    });
  });

  test('enviarNotificacion debe devolver 500 si el correo no existe o el dominio fue mal escrito (rechazo 550)', async () => {
    const errorDestinatario = Object.assign(
      new Error('550 5.1.1 The email account that you tried to reach does not exist'),
      { responseCode: 550 }
    );
    mockSendMail.mockRejectedValue(errorDestinatario);

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@gmal.com',
        estado: 'En proceso',
        hora: '09:00 AM',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'carlos@gmal.com' })
    );
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Hubo un error al procesar el envío del correo',
    });
  });

  test('enviarNotificacion debe devolver 400 y no llamar a Gmail si no llega el email o viene vacío', async () => {
    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: '',
        estado: 'Pendiente',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'El correo electrónico es obligatorio y debe tener un formato válido',
    });
  });

  test('enviarNotificacion debe devolver 500 si fallan las credenciales de Gmail (EAUTH)', async () => {
    const errorAuth = Object.assign(
      new Error('Invalid login: 535-5.7.8 Username and Password not accepted'),
      { code: 'EAUTH', responseCode: 535 }
    );
    mockSendMail.mockRejectedValue(errorAuth);

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Finalizado',
        hora: '04:00 PM',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Hubo un error al procesar el envío del correo',
    });
  });

  test('enviarNotificacion debe devolver 500 si Gmail rechaza por límite diario de envios', async () => {
    const errorCuota = Object.assign(new Error('Daily user sending quota exceeded'), {
      responseCode: 550,
    });
    mockSendMail.mockRejectedValue(errorCuota);

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Pendiente',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Hubo un error al procesar el envío del correo',
    });
  });

  test('enviarNotificacion debe devolver 500 y no llamar a sendMail si req.body es undefined', async () => {
    const req = {};
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(mockSendMail).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Hubo un error al procesar el envío del correo',
    });
  });

  test('enviarNotificacion debe enviar correo verde sin hora cuando el estado es "Pendiente"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-pendiente' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Pendiente',
        fecha_solicitud: '2026-11-25',
        hora: '08:00 AM',
        descripcion: 'Revisión general',
        nombre_equipo: 'Horno industrial',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    const opcionesEnviadas = mockSendMail.mock.calls[0][0];
    expect(opcionesEnviadas.html).toContain('#1abc9c');
    expect(opcionesEnviadas.html).toContain('Hemos recibido tu solicitud de servicio');
    expect(opcionesEnviadas.html).not.toContain('Hora programada:');
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('enviarNotificacion debe enviar correo verde con hora cuando el estado es "En proceso"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-en-proceso' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'En proceso',
        fecha_solicitud: '2026-11-25',
        hora: '11:30 AM',
        descripcion: 'Cambio de termostato',
        nombre_equipo: 'Freidora',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    const opcionesEnviadas = mockSendMail.mock.calls[0][0];
    expect(opcionesEnviadas.html).toContain('#1abc9c');
    expect(opcionesEnviadas.html).toContain('Tu solicitud ha sido aprobada tras la revisión');
    expect(opcionesEnviadas.html).toContain('11:30 AM');
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('enviarNotificacion debe enviar correo verde con hora cuando el estado es "Finalizado"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'ok-finalizado' });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'carlos@correo.com',
        estado: 'Finalizado',
        fecha_solicitud: '2026-11-25',
        hora: '04:00 PM',
        descripcion: 'Mantenimiento completado',
        nombre_equipo: 'Estufa industrial',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    const opcionesEnviadas = mockSendMail.mock.calls[0][0];
    expect(opcionesEnviadas.html).toContain('#1abc9c');
    expect(opcionesEnviadas.html).toContain('El servicio ha sido liquidado');
    expect(opcionesEnviadas.html).toContain('04:00 PM');
    expect(res.status).toHaveBeenCalledWith(200);
  });

  test('no debe enviar "undefined" en el HTML cuando faltan datos obligatorios en "En proceso"', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'envio-incompleto' });

    const req = {
      body: {
        email: 'carlos@correo.com',
        estado: 'En proceso',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    const opcionesEnviadas = mockSendMail.mock.calls[0][0];
    expect(opcionesEnviadas.html).not.toContain('undefined');
  });

  test('debe responder 500 si Nodemailer devuelve el destinatario en "rejected"', async () => {
    mockSendMail.mockResolvedValue({
      accepted: [],
      rejected: ['noexiste@dominio-falso.com'],
    });

    const req = {
      body: {
        nombreCliente: 'Carlos',
        email: 'noexiste@dominio-falso.com',
        estado: 'Finalizado',
        fecha_solicitud: '2026-11-25',
        hora: '05:00 PM',
        descripcion: 'Servicio terminado',
        nombre_equipo: 'Lavadora',
      },
    };
    const res = crearRespuesta();

    await enviarNotificacion(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
  });
});