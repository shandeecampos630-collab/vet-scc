// app.js - Versión mejorada con buscadores, roles, notificaciones y expedientes

// ============================================================
// 1. ESTADO GLOBAL
// ============================================================
let currentUser = null;
let currentUserRole = null;
let currentSection = 'dashboard';
let editingId = null;
let editingTable = null;
let ownersCache = [];
let petsCache = [];
let appointmentsCache = [];
let medicalRecordsCache = [];

// ============================================================
// 2. AUTH Y SESSION
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  // Pedir permiso para notificaciones (si el navegador lo soporta)
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }

  supabaseClient.auth.getSession().then(async ({ data }) => {
    if (data.session) {
      currentUser = data.session.user;
      await loadUserRole();
      showMainApp(true);
      loadDashboard();
      startNotificationChecker();
    } else {
      showMainApp(false);
    }
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      document.getElementById('authMessage').innerText = '❌ ' + error.message;
    } else {
      currentUser = data.user;
      await loadUserRole();
      showMainApp(true);
      loadDashboard();
      startNotificationChecker();
    }
  });

  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      document.getElementById('registerMessage').innerText = '❌ ' + error.message;
    } else {
      document.getElementById('registerMessage').innerText = '✅ Cuenta creada. Inicia sesión.';
    }
  });
});

async function loadUserRole() {
  if (!currentUser) return;
  const { data, error } = await supabaseClient
    .from('profiles')
    .select('role')
    .eq('id', currentUser.id)
    .single();
  if (error) {
    console.error('Error cargando rol:', error);
    currentUserRole = 'vet'; // fallback
  } else {
    currentUserRole = data?.role || 'vet';
  }
  document.getElementById('userRoleDisplay').innerText = 'Rol: ' + currentUserRole;
}

window.showAuthTab = (tab) => {
  document.getElementById('loginForm').style.display = tab === 'login' ? 'flex' : 'none';
  document.getElementById('registerForm').style.display = tab === 'register' ? 'flex' : 'none';
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`.tab-btn[onclick="showAuthTab('${tab}')"]`).classList.add('active');
};

window.logout = async () => {
  await supabaseClient.auth.signOut();
  currentUser = null;
  currentUserRole = null;
  showMainApp(false);
};

function showMainApp(logged) {
  document.getElementById('authContainer').style.display = logged ? 'none' : 'flex';
  document.getElementById('mainApp').style.display = logged ? 'block' : 'none';
}

// ============================================================
// 3. NAVEGACIÓN
// ============================================================
window.showSection = (section) => {
  currentSection = section;
  document.querySelectorAll('.section').forEach(el => el.classList.remove('active'));
  document.getElementById(section + 'Section').classList.add('active');

  document.querySelectorAll('.sidebar ul li').forEach(li => li.classList.remove('active'));
  const menuItem = document.querySelector(`.sidebar ul li[onclick="showSection('${section}')"]`);
  if (menuItem) menuItem.classList.add('active');

  const titles = {
    dashboard: 'Dashboard',
    owners: 'Gestión de Dueños',
    pets: 'Gestión de Mascotas',
    appointments: 'Gestión de Citas',
    medical: 'Expedientes Médicos'
  };
  document.getElementById('sectionTitle').innerText = titles[section] || section;

  const btn = document.getElementById('actionBtn');
  if (section === 'dashboard' || section === 'medical') {
    btn.style.display = 'none';
  } else {
    btn.style.display = 'inline-block';
    btn.innerText = '+ Agregar ' + (section === 'owners' ? 'Dueño' : section === 'pets' ? 'Mascota' : 'Cita');
  }

  if (section === 'dashboard') loadDashboard();
  else if (section === 'owners') loadOwners();
  else if (section === 'pets') loadPets();
  else if (section === 'appointments') loadAppointments();
  else if (section === 'medical') loadMedicalPetsSelect();
};

// ============================================================
// 4. DASHBOARD (con total expedientes)
// ============================================================
async function loadDashboard() {
  const { count: totalOwners } = await supabaseClient.from('owners').select('*', { count: 'exact', head: true });
  document.getElementById('totalOwners').innerText = totalOwners || 0;

  const { count: totalPets } = await supabaseClient.from('pets').select('*', { count: 'exact', head: true });
  document.getElementById('totalPets').innerText = totalPets || 0;

  const today = new Date().toISOString().split('T')[0];
  const { count: todayCount } = await supabaseClient.from('appointments').select('*', { count: 'exact', head: true }).eq('date', today);
  document.getElementById('todayAppointments').innerText = todayCount || 0;

  const { count: totalRecords } = await supabaseClient.from('medical_records').select('*', { count: 'exact', head: true });
  document.getElementById('totalRecords').innerText = totalRecords || 0;

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const nextWeekStr = nextWeek.toISOString().split('T')[0];
  const { data: upcoming } = await supabaseClient
    .from('appointments')
    .select('*, pets(name), owners(name)')
    .gte('date', today)
    .lte('date', nextWeekStr)
    .order('date', { ascending: true })
    .limit(5);

  const listDiv = document.getElementById('upcomingAppointmentsList');
  if (!upcoming || upcoming.length === 0) {
    listDiv.innerHTML = '<p style="color:#888;">No hay citas próximas.</p>';
  } else {
    listDiv.innerHTML = upcoming.map(a => `
      <div style="background:white; padding:12px; border-radius:8px; margin:5px 0; border-left:4px solid var(--primary);">
        <strong>${a.pets?.name || 'Mascota'}</strong> (${a.owners?.name || 'Dueño'}) - 
        ${a.date} a las ${a.time} - <span class="badge ${a.status}">${a.status}</span>
      </div>
    `).join('');
  }
}

// ============================================================
// 5. CRUD DUEÑOS (con búsqueda)
// ============================================================
async function loadOwners() {
  const { data, error } = await supabaseClient.from('owners').select('*').order('name');
  if (error) return alert('Error: ' + error.message);
  ownersCache = data;
  renderOwnersTable(data);
}

function renderOwnersTable(data) {
  const tbody = document.getElementById('ownersBody');
  const search = document.getElementById('searchOwners')?.value.toLowerCase() || '';
  const filtered = data.filter(o => o.name.toLowerCase().includes(search) || (o.phone || '').includes(search));
  tbody.innerHTML = filtered.map(o => `
    <tr>
      <td>${o.name}</td>
      <td>${o.phone || '-'}</td>
      <td>${o.email || '-'}</td>
      <td>
        <button class="btn-icon edit" onclick="editRecord('owners', ${o.id})"><i class="fas fa-edit"></i></button>
        ${currentUserRole === 'admin' ? `<button class="btn-icon delete" onclick="deleteRecord('owners', ${o.id})"><i class="fas fa-trash"></i></button>` : ''}
      </td>
    </tr>
  `).join('');
}

// ============================================================
// 6. CRUD MASCOTAS (con búsqueda)
// ============================================================
async function loadPets() {
  const { data, error } = await supabaseClient.from('pets').select('*, owners(name)').order('name');
  if (error) return alert('Error: ' + error.message);
  petsCache = data;
  renderPetsTable(data);
}

function renderPetsTable(data) {
  const tbody = document.getElementById('petsBody');
  const search = document.getElementById('searchPets')?.value.toLowerCase() || '';
  const filtered = data.filter(p => p.name.toLowerCase().includes(search) || (p.owners?.name || '').toLowerCase().includes(search));
  tbody.innerHTML = filtered.map(p => `
    <tr>
      <td>${p.name}</td>
      <td>${p.species || '-'}</td>
      <td>${p.breed || '-'}</td>
      <td>${p.owners?.name || 'Sin dueño'}</td>
      <td>
        <button class="btn-icon edit" onclick="editRecord('pets', ${p.id})"><i class="fas fa-edit"></i></button>
        <button class="btn-icon delete" onclick="deleteRecord('pets', ${p.id})"><i class="fas fa-trash"></i></button>
        <button class="btn-icon view" onclick="viewMedicalHistory(${p.id})"><i class="fas fa-notes-medical"></i></button>
      </td>
    </tr>
  `).join('');
}

// ============================================================
// 7. CRUD CITAS (con búsqueda y notificaciones)
// ============================================================
async function loadAppointments() {
  const { data, error } = await supabaseClient.from('appointments')
    .select('*, pets(name), owners(name)')
    .order('date', { ascending: false });
  if (error) return alert('Error: ' + error.message);
  appointmentsCache = data;
  renderAppointmentsTable(data);
}

function renderAppointmentsTable(data) {
  const tbody = document.getElementById('appointmentsBody');
  const search = document.getElementById('searchAppointments')?.value.toLowerCase() || '';
  const filtered = data.filter(a =>
    (a.pets?.name || '').toLowerCase().includes(search) ||
    (a.owners?.name || '').toLowerCase().includes(search) ||
    a.status.includes(search)
  );
  tbody.innerHTML = filtered.map(a => `
    <tr>
      <td>${a.pets?.name || 'N/A'}</td>
      <td>${a.owners?.name || 'N/A'}</td>
      <td>${a.date}</td>
      <td>${a.time}</td>
      <td><span class="badge ${a.status}">${a.status}</span></td>
      <td>
        <button class="btn-icon edit" onclick="editRecord('appointments', ${a.id})"><i class="fas fa-edit"></i></button>
        <button class="btn-icon delete" onclick="deleteRecord('appointments', ${a.id})"><i class="fas fa-trash"></i></button>
      </td>
    </tr>
  `).join('');
}

// ============================================================
// 8. FILTRO EN TABLAS (buscador)
// ============================================================
window.filterTable = (type) => {
  if (type === 'owners') renderOwnersTable(ownersCache);
  else if (type === 'pets') renderPetsTable(petsCache);
  else if (type === 'appointments') renderAppointmentsTable(appointmentsCache);
};

// ============================================================
// 9. NOTIFICACIONES Y RECORDATORIOS
// ============================================================
function startNotificationChecker() {
  setInterval(async () => {
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentTime = now.getHours().toString().padStart(2,'0') + ':' + now.getMinutes().toString().padStart(2,'0');

    // Buscar citas de hoy que estén a 15 minutos o menos
    const { data } = await supabaseClient
      .from('appointments')
      .select('*, pets(name), owners(name)')
      .eq('date', today)
      .eq('status', 'pending');

    if (data) {
      data.forEach(app => {
        const appTime = app.time; // formato "HH:MM"
        // Calcular diferencia en minutos
        const [h1, m1] = currentTime.split(':').map(Number);
        const [h2, m2] = appTime.split(':').map(Number);
        const diff = (h2 - h1) * 60 + (m2 - m1);
        if (diff >= 0 && diff <= 15) {
          showToast(`⏰ Recordatorio: Cita de ${app.pets?.name} con ${app.owners?.name} a las ${appTime}`);
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('VetSys - Recordatorio', {
              body: `Cita de ${app.pets?.name} a las ${appTime}`,
              icon: '🐾'
            });
          }
        }
      });
    }
  }, 60000); // cada minuto
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'warning' ? ' warning' : '');
  toast.innerText = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 8000);
}

// ============================================================
// 10. EXPEDIENTES MÉDICOS
// ============================================================
async function loadMedicalPetsSelect() {
  const { data } = await supabaseClient.from('pets').select('id, name').order('name');
  const select = document.getElementById('medicalPetSelect');
  select.innerHTML = '<option value="">Seleccionar mascota</option>' +
    data.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
  // También rellenar el select del modal
  const medSelect = document.getElementById('medPetId');
  medSelect.innerHTML = '<option value="">Seleccionar mascota</option>' +
    data.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
}

window.loadMedicalRecords = async () => {
  const petId = document.getElementById('medicalPetSelect').value;
  if (!petId) {
    document.getElementById('medicalRecordsList').innerHTML = '<p>Selecciona una mascota para ver su historial.</p>';
    return;
  }
  const { data, error } = await supabaseClient
    .from('medical_records')
    .select('*, appointments(date)')
    .eq('pet_id', petId)
    .order('date', { ascending: false });
  if (error) return alert('Error: ' + error.message);
  medicalRecordsCache = data;
  const list = document.getElementById('medicalRecordsList');
  if (!data || data.length === 0) {
    list.innerHTML = '<p style="color:#888;">No hay registros médicos para esta mascota.</p>';
  } else {
    list.innerHTML = data.map(r => `
      <div style="background:white; padding:15px; border-radius:var(--radius); margin:10px 0; box-shadow:var(--shadow);">
        <strong>📅 ${r.date}</strong> 
        ${r.appointments ? `(Cita: ${r.appointments.date})` : ''}
        <p><strong>Diagnóstico:</strong> ${r.diagnosis}</p>
        <p><strong>Tratamiento:</strong> ${r.treatment || 'N/A'}</p>
        <p><strong>Notas:</strong> ${r.notes || 'Sin notas'}</p>
        ${currentUserRole === 'admin' ? `<button class="btn-icon delete" onclick="deleteMedicalRecord(${r.id})"><i class="fas fa-trash"></i></button>` : ''}
      </div>
    `).join('');
  }
};

window.viewMedicalHistory = (petId) => {
  document.getElementById('medicalPetSelect').value = petId;
  showSection('medical');
  loadMedicalRecords();
};

window.openMedicalModal = async () => {
  document.getElementById('medicalModal').style.display = 'flex';
  document.getElementById('medicalModalTitle').innerText = 'Nuevo Registro Médico';
  // Cargar citas de la mascota seleccionada (si hay)
  const petId = document.getElementById('medicalPetSelect').value;
  if (petId) {
    const { data } = await supabaseClient.from('appointments').select('id, date').eq('pet_id', petId);
    const select = document.getElementById('medAppointmentId');
    select.innerHTML = '<option value="">Vincular a cita (opcional)</option>' +
      data.map(a => `<option value="${a.id}">${a.date}</option>`).join('');
  }
  document.getElementById('medPetId').value = petId;
  document.getElementById('medDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('medDiagnosis').value = '';
  document.getElementById('medTreatment').value = '';
  document.getElementById('medNotes').value = '';
};

window.closeMedicalModal = () => {
  document.getElementById('medicalModal').style.display = 'none';
};

document.getElementById('medicalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {
    pet_id: parseInt(document.getElementById('medPetId').value),
    date: document.getElementById('medDate').value,
    diagnosis: document.getElementById('medDiagnosis').value,
    treatment: document.getElementById('medTreatment').value,
    notes: document.getElementById('medNotes').value,
    appointment_id: parseInt(document.getElementById('medAppointmentId').value) || null,
    vet_id: currentUser.id
  };
  const { error } = await supabaseClient.from('medical_records').insert(data);
  if (error) {
    alert('Error al guardar: ' + error.message);
  } else {
    closeMedicalModal();
    loadMedicalRecords();
    showToast('✅ Registro médico guardado');
  }
});

window.deleteMedicalRecord = async (id) => {
  if (!confirm('¿Eliminar este registro?')) return;
  const { error } = await supabaseClient.from('medical_records').delete().eq('id', id);
  if (error) alert('Error: ' + error.message);
  else loadMedicalRecords();
};

// ============================================================
// 11. MODAL GENÉRICO (crear/editar)
// ============================================================
window.openModal = (table = null, id = null) => {
  if (!table) {
    if (currentSection === 'owners') table = 'owners';
    else if (currentSection === 'pets') table = 'pets';
    else if (currentSection === 'appointments') table = 'appointments';
    else return;
  }
  editingTable = table;
  editingId = id;

  const modal = document.getElementById('modal');
  const fields = document.getElementById('modalFields');
  const title = document.getElementById('modalTitle');
  fields.innerHTML = '';
  let html = '';

  if (table === 'owners') {
    title.innerText = id ? 'Editar Dueño' : 'Nuevo Dueño';
    const owner = id ? ownersCache.find(o => o.id === id) : { name: '', phone: '', email: '', address: '' };
    html = `
      <input type="text" id="ownerName" placeholder="Nombre *" value="${owner?.name || ''}" required>
      <input type="text" id="ownerPhone" placeholder="Teléfono" value="${owner?.phone || ''}">
      <input type="email" id="ownerEmail" placeholder="Email" value="${owner?.email || ''}">
      <input type="text" id="ownerAddress" placeholder="Dirección" value="${owner?.address || ''}">
    `;
  } else if (table === 'pets') {
    title.innerText = id ? 'Editar Mascota' : 'Nueva Mascota';
    const pet = id ? petsCache.find(p => p.id === id) : { name: '', species: '', breed: '', age: '', owner_id: '' };
    if (ownersCache.length === 0) loadOwners();
    html = `
      <input type="text" id="petName" placeholder="Nombre *" value="${pet?.name || ''}" required>
      <input type="text" id="petSpecies" placeholder="Especie" value="${pet?.species || ''}">
      <input type="text" id="petBreed" placeholder="Raza" value="${pet?.breed || ''}">
      <input type="number" id="petAge" placeholder="Edad" value="${pet?.age || ''}">
      <select id="petOwnerId">
        <option value="">Seleccionar Dueño</option>
        ${ownersCache.map(o => `<option value="${o.id}" ${pet?.owner_id === o.id ? 'selected' : ''}>${o.name}</option>`).join('')}
      </select>
    `;
  } else if (table === 'appointments') {
    title.innerText = id ? 'Editar Cita' : 'Nueva Cita';
    if (ownersCache.length === 0) loadOwners();
    if (petsCache.length === 0) loadPets();
    html = `
      <select id="appOwnerId" onchange="filterPetsByOwner(this.value)">
        <option value="">Seleccionar Dueño</option>
        ${ownersCache.map(o => `<option value="${o.id}">${o.name}</option>`).join('')}
      </select>
      <select id="appPetId">
        <option value="">Seleccionar Mascota</option>
        ${petsCache.map(p => `<option value="${p.id}" data-owner="${p.owner_id}">${p.name}</option>`).join('')}
      </select>
      <input type="date" id="appDate" required>
      <input type="time" id="appTime" required>
      <textarea id="appDescription" placeholder="Descripción / Motivo"></textarea>
      <select id="appStatus">
        <option value="pending">Pendiente</option>
        <option value="completed">Completada</option>
        <option value="cancelled">Cancelada</option>
      </select>
    `;
  }

  fields.innerHTML = html;
  modal.style.display = 'flex';

  // Si es edición de cita, precargar datos
  if (table === 'appointments' && id) {
    const app = appointmentsCache.find(a => a.id === id);
    if (app) {
      document.getElementById('appOwnerId').value = app.owner_id;
      filterPetsByOwner(app.owner_id);
      document.getElementById('appPetId').value = app.pet_id;
      document.getElementById('appDate').value = app.date;
      document.getElementById('appTime').value = app.time;
      document.getElementById('appDescription').value = app.description || '';
      document.getElementById('appStatus').value = app.status;
    }
  }
};

window.filterPetsByOwner = (ownerId) => {
  const petSelect = document.getElementById('appPetId');
  const options = petSelect.querySelectorAll('option');
  options.forEach(opt => {
    if (opt.value === '') return;
    const owner = opt.getAttribute('data-owner');
    opt.style.display = (ownerId === '' || owner == ownerId) ? 'block' : 'none';
  });
  petSelect.value = '';
};

window.closeModal = () => {
  document.getElementById('modal').style.display = 'none';
  editingId = null;
  editingTable = null;
};

window.onclick = (e) => {
  const modal = document.getElementById('modal');
  const medModal = document.getElementById('medicalModal');
  if (e.target === modal) closeModal();
  if (e.target === medModal) closeMedicalModal();
};

// ============================================================
// 12. EDITAR REGISTRO
// ============================================================
window.editRecord = (table, id) => {
  openModal(table, id);
};

// ============================================================
// 13. ELIMINAR REGISTRO (con control de roles)
// ============================================================
window.deleteRecord = async (table, id) => {
  if (table === 'owners' && currentUserRole !== 'admin') {
    return alert('❌ Solo los administradores pueden eliminar dueños.');
  }
  if (!confirm('¿Eliminar este registro?')) return;
  const { error } = await supabaseClient.from(table).delete().eq('id', id);
  if (error) return alert('Error: ' + error.message);
  refreshCurrentSection();
  showToast('🗑️ Registro eliminado');
};

// ============================================================
// 14. GUARDAR (submit del modal genérico)
// ============================================================
document.getElementById('modalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const table = editingTable;
  let data = {};
  let error = null;

  if (table === 'owners') {
    data = {
      name: document.getElementById('ownerName').value,
      phone: document.getElementById('ownerPhone').value,
      email: document.getElementById('ownerEmail').value,
      address: document.getElementById('ownerAddress').value
    };
    if (editingId) {
      ({ error } = await supabaseClient.from('owners').update(data).eq('id', editingId));
    } else {
      ({ error } = await supabaseClient.from('owners').insert(data));
    }
  } else if (table === 'pets') {
    data = {
      name: document.getElementById('petName').value,
      species: document.getElementById('petSpecies').value,
      breed: document.getElementById('petBreed').value,
      age: parseInt(document.getElementById('petAge').value) || null,
      owner_id: parseInt(document.getElementById('petOwnerId').value) || null
    };
    if (editingId) {
      ({ error } = await supabaseClient.from('pets').update(data).eq('id', editingId));
    } else {
      ({ error } = await supabaseClient.from('pets').insert(data));
    }
  } else if (table === 'appointments') {
    data = {
      pet_id: parseInt(document.getElementById('appPetId').value),
      owner_id: parseInt(document.getElementById('appOwnerId').value),
      date: document.getElementById('appDate').value,
      time: document.getElementById('appTime').value,
      description: document.getElementById('appDescription').value,
      status: document.getElementById('appStatus').value
    };
    if (editingId) {
      ({ error } = await supabaseClient.from('appointments').update(data).eq('id', editingId));
    } else {
      ({ error } = await supabaseClient.from('appointments').insert(data));
    }
  }

  if (error) {
    alert('Error al guardar: ' + error.message);
  } else {
    closeModal();
    refreshCurrentSection();
    showToast('✅ Guardado correctamente');
    // Si es una nueva cita, mostrar notificación de recordatorio
    if (table === 'appointments' && !editingId) {
      showToast(`📅 Cita programada para ${data.date} a las ${data.time}`);
    }
  }
});

// ============================================================
// 15. REFRESCAR SECCIÓN
// ============================================================
function refreshCurrentSection() {
  if (currentSection === 'dashboard') loadDashboard();
  else if (currentSection === 'owners') loadOwners();
  else if (currentSection === 'pets') loadPets();
  else if (currentSection === 'appointments') loadAppointments();
  else if (currentSection === 'medical') loadMedicalRecords();
  loadOwners(); // cache
  loadPets();   // cache
}

// ============================================================
// 16. INICIO
// ============================================================
// (ya está en DOMContentLoaded)