// Form validators
export function validateSaleForm(formData) {
  const errors = {};
  
  if (!formData.dia) {
    errors.dia = 'Fecha es requerida';
  }
  
  if (!formData.paquete) {
    errors.paquete = 'Paquete es requerido';
  }
  
  const monto = parseFloat(formData.montoUSD);
  if (isNaN(monto) || monto <= 0) {
    errors.montoUSD = 'Monto USD requerido y mayor a 0';
  }
  
  const procesable = parseFloat(formData.procesablePct);
  if (isNaN(procesable) || procesable < 0 || procesable > 100) {
    errors.procesablePct = '% Procesable debe ser 0-100';
  }
  
  const downPayment = parseFloat(formData.downPaymentPct);
  if (isNaN(downPayment) || downPayment < 0 || downPayment > 100) {
    errors.downPaymentPct = '% Down Payment debe ser 0-100';
  }
  
  const spiff = parseFloat(formData.spiffUSD);
  if (formData.spiffUSD && (isNaN(spiff) || spiff < 0)) {
    errors.spiffUSD = 'Spiff debe ser >= 0';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
}

export function validateVendedorForm(formData) {
  const errors = {};
  
  if (!formData.nombre || formData.nombre.trim().length < 2) {
    errors.nombre = 'Nombre debe tener al menos 2 caracteres';
  }
  
  // El acceso es por nombre de usuario (sin email). Se admiten letras, numeros,
  // punto, guion y guion bajo.
  const usuario = String(formData.usuario || '').trim();
  if (!usuario) {
    errors.usuario = 'Usuario requerido';
  } else if (usuario.length < 3) {
    errors.usuario = 'Usuario debe tener al menos 3 caracteres';
  } else if (usuario.length > 40) {
    errors.usuario = 'Usuario no puede pasar de 40 caracteres';
  } else if (!/^[a-zA-Z0-9._-]+$/.test(usuario)) {
    errors.usuario = 'Usuario solo admite letras, numeros, punto, guion y guion bajo';
  }
  
  // La contrasena solo es obligatoria al CREAR. Al editar, dejarla vacia significa
  // "no cambiar la contrasena".
  const password = formData.password || '';
  const passwordRequerida = formData.passwordRequerida !== false;
  if (passwordRequerida && !password) {
    errors.password = 'Contraseña requerida';
  } else if (password && password.length < 6) {
    errors.password = 'Contraseña mínimo 6 caracteres';
  }
  
  const sueldoMensual = formData.sueldoMensualDOP ?? formData.sueldoQuincenalDOP;
  if (formData.tieneSueldo && (!sueldoMensual || parseFloat(sueldoMensual) <= 0)) {
    errors.sueldoMensualDOP = 'Sueldo mensual requerido si tiene sueldo';
  }
  
  if (!formData.metaMensualUSD || parseFloat(formData.metaMensualUSD) <= 0) {
    errors.metaMensualUSD = 'Meta mensual requerida';
  }
  
  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
}

export function validateConfigForm(formData) {
  const errors = {};
  
  const monthlyTarget = parseFloat(formData.monthlyTargetUSD);
  if (isNaN(monthlyTarget) || monthlyTarget <= 0) {
    errors.monthlyTargetUSD = 'Meta mensual debe ser > 0';
  }
  
  const realTarget = parseFloat(formData.realTargetUSD);
  if (isNaN(realTarget) || realTarget <= 0) {
    errors.realTargetUSD = 'Meta real debe ser > 0';
  }
  
  if (realTarget > monthlyTarget) {
    errors.realTargetUSD = 'Meta real no puede ser mayor a meta mensual';
  }
  
  const minClose = parseFloat(formData.minCloseRatePct);
  if (isNaN(minClose) || minClose < 0 || minClose > 100) {
    errors.minCloseRatePct = '% Cierre mínimo 0-100';
  }
  
  const sueldo = parseFloat(formData.sueldoMensualDOP ?? formData.sueldoQuincenalDOP);
  if (isNaN(sueldo) || sueldo < 0) {
    errors.sueldoMensualDOP = 'Sueldo mensual debe ser >= 0';
  }
  
  const comisionConSueldo = parseFloat(formData.comisionConSueldoPct);
  if (isNaN(comisionConSueldo) || comisionConSueldo < 0 || comisionConSueldo > 100) {
    errors.comisionConSueldoPct = '% Comisión con sueldo debe ser 0-100';
  }
  
  const comisionSinSueldo = parseFloat(formData.comisionSinSueldoPct);
  if (isNaN(comisionSinSueldo) || comisionSinSueldo < 0 || comisionSinSueldo > 100) {
    errors.comisionSinSueldoPct = '% Comisión sin sueldo debe ser 0-100';
  }

  const rate = parseFloat(formData.usdRateDOP);
  if (isNaN(rate) || rate <= 0) {
    errors.usdRateDOP = 'Tasa USD/DOP debe ser > 0';
  }
  
  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
}

export function validateArqueoForm(formData) {
  const errors = {};
  
  if (!formData.fecha) {
    errors.fecha = 'Fecha es requerida';
  }
  
  const efectivoReal = parseFloat(formData.efectivoRealDOP);
  if (isNaN(efectivoReal) || efectivoReal < 0) {
    errors.efectivoRealDOP = 'Efectivo real debe ser >= 0';
  }
  
  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
}