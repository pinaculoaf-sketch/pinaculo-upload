/**
 * PINÁCULO — SISTEMA DE UPLOAD DE PROJETOS E ARQUIVOS
 * Fila Concorrente por Projetos, Validação e Progresso Real
 */

(function () {
  'use strict';

  const CONCURRENCY_LIMIT = 3;
  const API_UPLOAD_URL = '/api/upload';

  // Elementos do DOM
  const companyNameInput = document.getElementById('companyName');
  const companyError = document.getElementById('companyError');
  const projectsContainer = document.getElementById('projectsContainer');
  const btnAddProject = document.getElementById('btnAddProject');
  const addProjectWrapper = document.getElementById('addProjectWrapper');
  
  const globalProgressCard = document.getElementById('globalProgressCard');
  const globalProgressTitle = document.getElementById('globalProgressTitle');
  const globalProgressPercent = document.getElementById('globalProgressPercent');
  const globalProgressBarFill = document.getElementById('globalProgressBarFill');
  const globalProgressCount = document.getElementById('globalProgressCount');
  const globalProgressSize = document.getElementById('globalProgressSize');
  
  const btnSubmit = document.getElementById('btnSubmit');
  const btnSubmitText = document.getElementById('btnSubmitText');
  const actionContainer = document.getElementById('actionContainer');
  const successBox = document.getElementById('successBox');
  const generalErrorBox = document.getElementById('generalErrorBox');
  const generalErrorMessage = document.getElementById('generalErrorMessage');
  const btnSendMore = document.getElementById('btnSendMore');
  const btnRetryFailed = document.getElementById('btnRetryFailed');

  // Estado da Aplicação
  let projects = [];
  let isUploading = false;
  let activeUploads = 0;

  // ==========================================
  // 1. HELPERS E FORMATAÇÃO
  // ==========================================
  function formatBytes(bytes, decimals = 2) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  function getFileExtension(filename) {
    const parts = filename.split('.');
    return parts.length > 1 ? parts.pop().toUpperCase().slice(0, 4) : 'FILE';
  }

  function generateId(prefix = 'id') {
    return prefix + '_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
  }

  // ==========================================
  // 2. GERENCIAMENTO DE PROJETOS E ARQUIVOS
  // ==========================================
  function createNewProject() {
    return {
      id: generateId('proj'),
      name: '',
      details: '',
      files: []
    };
  }

  function addProject() {
    if (isUploading) return;
    projects.push(createNewProject());
    renderProjects();
    updateSubmitButton();
  }

  function removeProject(projectId) {
    if (isUploading || projects.length <= 1) return;
    projects = projects.filter(p => p.id !== projectId);
    renderProjects();
    updateSubmitButton();
  }

  function addFilesToProject(projectId, fileList) {
    if (!fileList || fileList.length === 0 || isUploading) return;
    
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    successBox.style.display = 'none';
    generalErrorBox.style.display = 'none';

    Array.from(fileList).forEach(file => {
      const exists = project.files.some(f => f.file.name === file.name && f.file.size === file.size);
      if (!exists) {
        project.files.push({
          id: generateId('file'),
          file: file,
          status: 'waiting', // waiting | uploading | success | error
          progress: 0,
          uploadedBytes: 0,
          totalBytes: file.size,
          xhr: null,
          errorMsg: ''
        });
      }
    });

    renderProjects();
    updateSubmitButton();
  }

  function removeFileFromProject(projectId, fileId) {
    if (isUploading) return;
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    project.files = project.files.filter(f => f.id !== fileId);
    renderProjects();
    updateSubmitButton();
  }

  // ==========================================
  // 3. RENDERIZAÇÃO DA INTERFACE DINÂMICA
  // ==========================================
  function renderProjects() {
    projectsContainer.innerHTML = projects.map((proj, index) => {
      const projNumber = index + 1;
      const canRemove = projects.length > 1 && !isUploading;

      const filesHtml = proj.files.length > 0 ? `
        <div class="project-files-container">
          <div class="project-files-header">Arquivos selecionados (${proj.files.length})</div>
          ${proj.files.map(item => {
            const ext = getFileExtension(item.file.name);
            let statusBadge = '';
            let itemClass = 'file-item';

            if (item.status === 'waiting') {
              statusBadge = `<span class="file-status-badge status-waiting">Aguardando</span>`;
            } else if (item.status === 'uploading') {
              itemClass += ' uploading';
              statusBadge = `<span class="file-status-badge status-uploading">${item.progress}%</span>`;
            } else if (item.status === 'success') {
              itemClass += ' success';
              statusBadge = `<span class="file-status-badge status-success">✓ Enviado</span>`;
            } else if (item.status === 'error') {
              itemClass += ' error';
              statusBadge = `<span class="file-status-badge status-error" title="${item.errorMsg || 'Erro'}">Erro</span>`;
            }

            return `
              <div class="${itemClass}" id="file-${item.id}">
                <div class="file-item-main">
                  <div class="file-item-left">
                    <div class="file-icon">${ext}</div>
                    <div class="file-meta">
                      <div class="file-name" title="${item.file.name}">${item.file.name}</div>
                      <div class="file-size">${formatBytes(item.file.size)}</div>
                    </div>
                  </div>
                  <div class="file-item-right">
                    <div class="status-container">${statusBadge}</div>
                    ${!isUploading ? `
                      <button type="button" class="btn-remove-file" data-proj-id="${proj.id}" data-file-id="${item.id}" title="Remover arquivo">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    ` : ''}
                  </div>
                </div>
                <div class="file-progress-container" style="display: ${item.status === 'uploading' ? 'block' : 'none'};">
                  <div class="file-progress-fill" style="width: ${item.progress}%;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : '';

      return `
        <div class="project-card" id="card-${proj.id}">
          <div class="project-card-header">
            <div class="project-badge">Projeto ${projNumber}</div>
            ${canRemove ? `
              <button type="button" class="btn-remove-project" data-proj-id="${proj.id}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
                <span>Remover projeto</span>
              </button>
            ` : ''}
          </div>

          <!-- Nome do Projeto -->
          <div class="form-group">
            <label class="form-label" for="name-${proj.id}">
              Nome do Projeto <span class="required-star">*</span>
            </label>
            <div class="input-wrapper">
              <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
              <input 
                type="text" 
                id="name-${proj.id}" 
                placeholder="Ex: Edifício Horizon ou Residencial Park" 
                value="${proj.name || ''}"
                data-proj-id="${proj.id}"
                class="proj-name-input"
                ${isUploading ? 'disabled' : ''}
              />
            </div>
            <span class="field-error proj-error" id="error-${proj.id}" style="display: none;">Informe o nome deste projeto.</span>
          </div>

          <!-- Detalhes do Projeto -->
          <div class="form-group">
            <label class="form-label" for="details-${proj.id}">
              Detalhes ou Observações do Projeto <span style="font-size: 12px; font-weight: normal; color: var(--text-muted);">(Opcional)</span>
            </label>
            <div class="input-wrapper">
              <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="top: 14px;">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>
              <textarea 
                id="details-${proj.id}" 
                placeholder="Ex: Envio dos vídeos brutos da fachada, renders 3D e plantas atualizadas..."
                data-proj-id="${proj.id}"
                class="proj-details-input"
                ${isUploading ? 'disabled' : ''}
              >${proj.details || ''}</textarea>
            </div>
          </div>

          <!-- Dropzone do Projeto -->
          ${!isUploading ? `
            <div class="dropzone" data-proj-id="${proj.id}">
              <input 
                type="file" 
                multiple 
                class="file-input-hidden" 
                data-proj-id="${proj.id}"
              />
              <div class="dropzone-content">
                <div class="dropzone-icon-circle">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
                <p class="dropzone-title">Arraste os arquivos deste projeto aqui</p>
                <p class="dropzone-or">ou</p>
                <button type="button" class="btn-browse" data-proj-id="${proj.id}">Selecionar arquivos</button>
                <p class="dropzone-hint">Vídeos, imagens, ZIP, PDFs, renders e arquivos pesados</p>
              </div>
            </div>
          ` : ''}

          <!-- Lista de Arquivos -->
          ${filesHtml}
        </div>
      `;
    }).join('');

    attachEventListeners();
  }

  function attachEventListeners() {
    projectsContainer.querySelectorAll('.proj-name-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const id = e.target.getAttribute('data-proj-id');
        const proj = projects.find(p => p.id === id);
        if (proj) {
          proj.name = e.target.value;
          const errorSpan = document.getElementById(`error-${id}`);
          if (errorSpan && e.target.value.trim()) errorSpan.style.display = 'none';
        }
        updateSubmitButton();
      });
    });

    projectsContainer.querySelectorAll('.proj-details-input').forEach(textarea => {
      textarea.addEventListener('input', (e) => {
        const id = e.target.getAttribute('data-proj-id');
        const proj = projects.find(p => p.id === id);
        if (proj) {
          proj.details = e.target.value;
        }
      });
    });

    projectsContainer.querySelectorAll('.btn-remove-project').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.getAttribute('data-proj-id');
        removeProject(id);
      });
    });

    projectsContainer.querySelectorAll('.btn-remove-file').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const projId = e.currentTarget.getAttribute('data-proj-id');
        const fileId = e.currentTarget.getAttribute('data-file-id');
        removeFileFromProject(projId, fileId);
      });
    });

    projectsContainer.querySelectorAll('.dropzone').forEach(dz => {
      const projId = dz.getAttribute('data-proj-id');
      const fileInput = dz.querySelector('.file-input-hidden');
      const btnBrowse = dz.querySelector('.btn-browse');

      if (btnBrowse && fileInput) {
        btnBrowse.addEventListener('click', (e) => {
          e.stopPropagation();
          fileInput.click();
        });
      }

      if (fileInput) {
        dz.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => {
          addFilesToProject(projId, e.target.files);
          e.target.value = '';
        });
      }

      ['dragenter', 'dragover'].forEach(evt => {
        dz.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dz.classList.add('drag-active');
        });
      });

      ['dragleave', 'drop'].forEach(evt => {
        dz.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dz.classList.remove('drag-active');
        });
      });

      dz.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        if (dt && dt.files) {
          addFilesToProject(projId, dt.files);
        }
      });
    });
  }

  // Atualização Cirúrgica do Progresso sem recriar o DOM
  function updateSingleFileProgressUI(fileItem) {
    const fileEl = document.getElementById(`file-${fileItem.id}`);
    if (!fileEl) return;

    const fillEl = fileEl.querySelector('.file-progress-fill');
    const containerEl = fileEl.querySelector('.file-progress-container');
    const statusContainer = fileEl.querySelector('.status-container');

    if (containerEl) containerEl.style.display = 'block';
    if (fillEl) fillEl.style.width = fileItem.progress + '%';
    
    if (statusContainer) {
      if (fileItem.status === 'uploading') {
        statusContainer.innerHTML = `<span class="file-status-badge status-uploading">${fileItem.progress}%</span>`;
      } else if (fileItem.status === 'success') {
        statusContainer.innerHTML = `<span class="file-status-badge status-success">✓ Enviado</span>`;
        if (containerEl) containerEl.style.display = 'none';
      } else if (fileItem.status === 'error') {
        statusContainer.innerHTML = `<span class="file-status-badge status-error" title="${fileItem.errorMsg || 'Erro'}">Erro</span>`;
      }
    }
  }

  function updateSubmitButton() {
    let totalFiles = 0;
    projects.forEach(p => {
      totalFiles += p.files.filter(f => f.status === 'waiting' || f.status === 'error').length;
    });

    const hasFiles = totalFiles > 0;
    btnSubmit.disabled = !hasFiles || isUploading;

    if (isUploading) {
      btnSubmitText.textContent = 'Enviando arquivos...';
    } else {
      const projCount = projects.length;
      if (hasFiles) {
        btnSubmitText.textContent = `Enviar ${totalFiles} ${totalFiles === 1 ? 'arquivo' : 'arquivos'} (${projCount} ${projCount === 1 ? 'projeto' : 'projetos'})`;
      } else {
        btnSubmitText.textContent = 'Enviar arquivos';
      }
    }
  }

  function updateGlobalProgress() {
    let totalBytes = 0;
    let uploadedBytes = 0;
    let totalFilesCount = 0;
    let completedFilesCount = 0;

    projects.forEach(p => {
      p.files.forEach(f => {
        totalBytes += f.totalBytes;
        uploadedBytes += f.uploadedBytes;
        totalFilesCount++;
        if (f.status === 'success') completedFilesCount++;
      });
    });

    const percent = totalBytes > 0 ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;
    globalProgressBarFill.style.width = percent + '%';
    globalProgressPercent.textContent = percent + '%';
    globalProgressCount.textContent = `${completedFilesCount} de ${totalFilesCount} arquivos enviados`;
    globalProgressSize.textContent = `${formatBytes(uploadedBytes)} / ${formatBytes(totalBytes)}`;
  }

  // ==========================================
  // 4. MOTOR DE UPLOAD DA FILA GLOBAL
  // ==========================================
  function getAllPendingFiles() {
    const queue = [];
    projects.forEach(proj => {
      proj.files.forEach(fileItem => {
        if (fileItem.status === 'waiting') {
          queue.push({
            project: proj,
            fileItem: fileItem
          });
        }
      });
    });
    return queue;
  }

  function validateBeforeUpload() {
    const company = companyNameInput.value.trim();
    if (!company) {
      companyError.style.display = 'block';
      companyNameInput.focus();
      return false;
    }
    companyError.style.display = 'none';

    let hasInvalidProject = false;
    projects.forEach(proj => {
      const errorSpan = document.getElementById(`error-${proj.id}`);
      if (!proj.name || !proj.name.trim()) {
        if (errorSpan) errorSpan.style.display = 'block';
        hasInvalidProject = true;
      } else if (errorSpan) {
        errorSpan.style.display = 'none';
      }
    });

    if (hasInvalidProject) return false;
    return true;
  }

  function startUploadProcess() {
    if (!validateBeforeUpload()) return;

    isUploading = true;
    companyNameInput.disabled = true;
    addProjectWrapper.style.display = 'none';
    globalProgressCard.style.display = 'flex';
    successBox.style.display = 'none';
    generalErrorBox.style.display = 'none';

    updateSubmitButton();
    renderProjects();
    updateGlobalProgress();

    // Inicia a quantidade configurada de uploads simultâneos
    for (let i = 0; i < CONCURRENCY_LIMIT; i++) {
      processNextInGlobalQueue();
    }
  }

  function processNextInGlobalQueue() {
    const pendingList = getAllPendingFiles();

    if (pendingList.length === 0) {
      if (activeUploads === 0) {
        finishOverallUpload();
      }
      return;
    }

    if (activeUploads >= CONCURRENCY_LIMIT) return;

    activeUploads++;
    const nextTask = pendingList[0];
    nextTask.fileItem.status = 'uploading';
    updateSingleFileProgressUI(nextTask.fileItem);
    uploadSingleFileTask(nextTask);
  }

  function uploadSingleFileTask(task) {
    const { project, fileItem } = task;
    fileItem.progress = 0;
    fileItem.uploadedBytes = 0;

    const formData = new FormData();
    formData.append('companyName', companyNameInput.value.trim());
    formData.append('projectName', project.name.trim());
    formData.append('projectDetails', (project.details || '').trim());
    formData.append('file', fileItem.file, fileItem.file.name);

    const xhr = new XMLHttpRequest();
    fileItem.xhr = xhr;

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        fileItem.uploadedBytes = e.loaded;
        fileItem.progress = Math.min(99, Math.round((e.loaded / e.total) * 100));
        updateSingleFileProgressUI(fileItem);
        updateGlobalProgress();
      }
    });

    xhr.addEventListener('load', () => {
      activeUploads--;
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText);
          if (res.success) {
            fileItem.status = 'success';
            fileItem.progress = 100;
            fileItem.uploadedBytes = fileItem.totalBytes;
          } else {
            fileItem.status = 'error';
            fileItem.errorMsg = res.message || 'Erro no envio';
          }
        } catch (e) {
          fileItem.status = 'error';
          fileItem.errorMsg = 'Resposta inválida do servidor.';
        }
      } else {
        fileItem.status = 'error';
        try {
          const errRes = JSON.parse(xhr.responseText);
          fileItem.errorMsg = errRes.message || `Erro HTTP ${xhr.status}`;
        } catch (e) {
          fileItem.errorMsg = `Falha na conexão (${xhr.status})`;
        }
      }

      updateSingleFileProgressUI(fileItem);
      updateGlobalProgress();
      processNextInGlobalQueue();
    });

    xhr.addEventListener('error', () => {
      activeUploads--;
      fileItem.status = 'error';
      fileItem.errorMsg = 'Erro de conexão.';
      updateSingleFileProgressUI(fileItem);
      updateGlobalProgress();
      processNextInGlobalQueue();
    });

    xhr.addEventListener('abort', () => {
      activeUploads--;
      fileItem.status = 'error';
      fileItem.errorMsg = 'Cancelado.';
      updateSingleFileProgressUI(fileItem);
      updateGlobalProgress();
      processNextInGlobalQueue();
    });

    xhr.open('POST', API_UPLOAD_URL, true);
    xhr.send(formData);
  }

  function finishOverallUpload() {
    isUploading = false;
    companyNameInput.disabled = false;
    addProjectWrapper.style.display = 'flex';
    updateSubmitButton();

    let hasErrors = false;
    let allSuccess = true;

    projects.forEach(p => {
      p.files.forEach(f => {
        if (f.status === 'error') hasErrors = true;
        if (f.status !== 'success') allSuccess = false;
      });
    });

    if (allSuccess) {
      globalProgressCard.style.display = 'none';
      projectsContainer.style.display = 'none';
      addProjectWrapper.style.display = 'none';
      actionContainer.style.display = 'none';
      successBox.style.display = 'flex';
    } else if (hasErrors) {
      generalErrorBox.style.display = 'flex';
      generalErrorMessage.textContent = 'Alguns arquivos encontraram instabilidade. Você pode tentar reenviar os itens pendentes.';
    }
  }

  function retryFailedUploads() {
    generalErrorBox.style.display = 'none';
    projects.forEach(p => {
      p.files.forEach(f => {
        if (f.status === 'error') {
          f.status = 'waiting';
          f.progress = 0;
          f.uploadedBytes = 0;
          f.errorMsg = '';
        }
      });
    });
    startUploadProcess();
  }

  function resetAll() {
    successBox.style.display = 'none';
    generalErrorBox.style.display = 'none';
    globalProgressCard.style.display = 'none';
    projectsContainer.style.display = 'flex';
    addProjectWrapper.style.display = 'flex';
    actionContainer.style.display = 'block';

    projects = [createNewProject()];
    renderProjects();
    updateSubmitButton();
  }

  // ==========================================
  // 5. INICIALIZAÇÃO
  // ==========================================
  companyNameInput.addEventListener('input', () => {
    if (companyNameInput.value.trim()) companyError.style.display = 'none';
  });

  btnAddProject.addEventListener('click', addProject);
  btnSubmit.addEventListener('click', startUploadProcess);
  btnRetryFailed.addEventListener('click', retryFailedUploads);
  btnSendMore.addEventListener('click', resetAll);

  // Inicia com 1 projeto padrão
  projects = [createNewProject()];
  renderProjects();
  updateSubmitButton();

})();
