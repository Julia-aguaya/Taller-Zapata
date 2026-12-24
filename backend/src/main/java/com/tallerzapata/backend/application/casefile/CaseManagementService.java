package com.tallerzapata.backend.application.casefile;

import com.tallerzapata.backend.api.casefile.CaseIncidentUpdateRequest;
import com.tallerzapata.backend.api.casefile.CaseIncidentResponse;
import com.tallerzapata.backend.api.casefile.CasePersonAddRequest;
import com.tallerzapata.backend.api.casefile.CasePersonResponse;
import com.tallerzapata.backend.api.casefile.CasePersonUpdateRequest;
import com.tallerzapata.backend.api.casefile.CaseVehicleAddRequest;
import com.tallerzapata.backend.application.common.ConflictException;
import com.tallerzapata.backend.application.common.ResourceNotFoundException;
import com.tallerzapata.backend.application.security.CaseAccessControlService;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseIncidentEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseIncidentRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseTypeEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseTypeRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseVehicleEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseVehicleRepository;
import com.tallerzapata.backend.infrastructure.persistence.insurance.CaseLegalEntity;
import com.tallerzapata.backend.infrastructure.persistence.insurance.CaseLegalRepository;
import com.tallerzapata.backend.infrastructure.persistence.insurance.InsuranceProcessingEntity;
import com.tallerzapata.backend.infrastructure.persistence.insurance.InsuranceProcessingRepository;
import com.tallerzapata.backend.infrastructure.persistence.person.PersonRepository;
import com.tallerzapata.backend.infrastructure.persistence.vehicle.VehicleRepository;
import com.tallerzapata.backend.infrastructure.security.AuthenticatedUser;
import com.tallerzapata.backend.infrastructure.security.CurrentUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
public class CaseManagementService {

    private final InsuranceRepairCasePolicy insuranceRepairCasePolicy = new InsuranceRepairCasePolicy();

    private final CaseRepository caseRepository;
    private final CasePersonRepository casePersonRepository;
    private final CaseVehicleRepository caseVehicleRepository;
    private final CaseIncidentRepository caseIncidentRepository;
    private final PersonRepository personRepository;
    private final VehicleRepository vehicleRepository;
    private final CaseAccessControlService accessControlService;
    private final CurrentUserService currentUserService;
    private final CaseAuditService caseAuditService;
    private final CaseTypeRepository caseTypeRepository;
    private final InsuranceProcessingRepository insuranceProcessingRepository;
    private final CaseLegalRepository caseLegalRepository;
    private final LawyerThirdPartyOwnership lawyerThirdPartyOwnership;

    public CaseManagementService(
            CaseRepository caseRepository,
            CasePersonRepository casePersonRepository,
            CaseVehicleRepository caseVehicleRepository,
            CaseIncidentRepository caseIncidentRepository,
            PersonRepository personRepository,
            VehicleRepository vehicleRepository,
            CaseAccessControlService accessControlService,
            CurrentUserService currentUserService,
            CaseAuditService caseAuditService,
            CaseTypeRepository caseTypeRepository,
            InsuranceProcessingRepository insuranceProcessingRepository,
            CaseLegalRepository caseLegalRepository,
            LawyerThirdPartyOwnership lawyerThirdPartyOwnership
    ) {
        this.caseRepository = caseRepository;
        this.casePersonRepository = casePersonRepository;
        this.caseVehicleRepository = caseVehicleRepository;
        this.caseIncidentRepository = caseIncidentRepository;
        this.personRepository = personRepository;
        this.vehicleRepository = vehicleRepository;
        this.accessControlService = accessControlService;
        this.currentUserService = currentUserService;
        this.caseAuditService = caseAuditService;
        this.caseTypeRepository = caseTypeRepository;
        this.insuranceProcessingRepository = insuranceProcessingRepository;
        this.caseLegalRepository = caseLegalRepository;
        this.lawyerThirdPartyOwnership = lawyerThirdPartyOwnership;
    }

    @Transactional
    public void addPersonToCase(Long caseId, CasePersonAddRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.crear");

        if (!personRepository.existsById(request.personId())) {
            throw new ResourceNotFoundException("No existe la persona " + request.personId());
        }
        if (request.vehicleId() != null && !vehicleRepository.existsById(request.vehicleId())) {
            throw new ResourceNotFoundException("No existe el vehiculo " + request.vehicleId());
        }

        String caseRoleCode = normalizeCode(request.caseRoleCode());
        CasePersonEntity existingOwner = "TITULAR".equals(caseRoleCode) && request.vehicleId() != null && isThirdPartyLawyer(caseEntity)
                ? casePersonRepository.findFirstByCaseIdAndPersonIdAndCaseRoleCodeAndVehicleId(caseId, request.personId(), caseRoleCode, request.vehicleId()).orElse(null)
                : null;
        Integer ownershipPercentage = validateRegistryOwnershipPercentage(caseEntity, existingOwner == null ? null : existingOwner.getId(), caseRoleCode, request.vehicleId(), request.porcentajeTitularidad());

        boolean isMain = Boolean.TRUE.equals(request.isMain());
        if (isMain && (existingOwner == null || !Boolean.TRUE.equals(existingOwner.getPrincipal())) && casePersonRepository.existsByCaseIdAndPrincipalTrue(caseId)) {
            throw new ConflictException("El caso ya tiene una persona principal");
        }

        CasePersonEntity entity = existingOwner == null ? new CasePersonEntity() : existingOwner;
        entity.setCaseId(caseId);
        entity.setPersonId(request.personId());
        entity.setCaseRoleCode(caseRoleCode);
        entity.setVehicleId(request.vehicleId());
        if (existingOwner == null || request.isMain() != null) entity.setPrincipal(isMain);
        if (existingOwner == null || request.notes() != null) entity.setNotas(blankToNull(request.notes()));
        entity.setRegistryOwnershipPercentage(ownershipPercentage);
        entity = casePersonRepository.save(entity);

        caseAuditService.register(
                currentUser.id(),
                caseId,
                "caso_personas",
                entity.getId(),
                existingOwner == null ? "agregar_persona_caso" : "actualizar_persona_caso",
                null,
                caseAuditService.toJson(CaseAuditService.auditMap("personId", entity.getPersonId(), "caseRoleCode", entity.getCaseRoleCode(), "isMain", entity.getPrincipal(), "porcentajeTitularidad", ownershipPercentage)),
                caseAuditService.toJson(Map.of("domain", "casefile")),
                httpRequest
        );
    }

    private Integer validateRegistryOwnershipPercentage(CaseEntity caseEntity, Long excludedRelationId, String caseRoleCode, Long vehicleId, Integer percentage) {
        Long caseId = caseEntity.getId();
        if (percentage == null) {
            if (isThirdPartyOwnershipCase(caseEntity) && "TITULAR".equals(caseRoleCode) && vehicleId != null) throw new ConflictException("El porcentaje de titularidad es obligatorio para titulares registrales");
            return null;
        }
        if (!"TITULAR".equals(caseRoleCode)) {
            throw new ConflictException("El porcentaje de titularidad solo aplica a titulares registrales");
        }
        if (isThirdPartyOwnershipCase(caseEntity) && (percentage <= 0 || percentage > 100)) {
            throw new ConflictException("El porcentaje de titularidad debe estar entre 1 y 100");
        }
        if (!isThirdPartyOwnershipCase(caseEntity) && percentage != 100 && percentage != 50) {
            throw new ConflictException("El porcentaje de titularidad solo puede ser 100 o 50");
        }
        List<CasePersonEntity> existingTitulares = casePersonRepository.findByCaseIdAndCaseRoleCodeOrderByIdAsc(caseId, caseRoleCode);
        int registered = existingTitulares.stream()
                .filter(titular -> Objects.equals(vehicleId, titular.getVehicleId()))
                .filter(titular -> !titular.getId().equals(excludedRelationId))
                .map(CasePersonEntity::getRegistryOwnershipPercentage)
                .filter(existing -> existing != null)
                .reduce(0, Integer::sum);
        int primaryLawyerOwnerPercentage = isThirdPartyLawyer(caseEntity)
                ? lawyerThirdPartyOwnership.incidentPercentageForVehicle(caseId, vehicleId)
                : 0;
        if (primaryLawyerOwnerPercentage + registered + percentage > 100) {
            throw new ConflictException("La titularidad registrada del vehiculo supera el 100%");
        }
        return percentage;
    }

    @Transactional
    public void updateCasePerson(Long caseId, Long relationId, CasePersonUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.crear");
        requireThirdPartyOwnershipCase(caseEntity);
        CasePersonEntity entity = casePersonRepository.findByIdAndCaseId(relationId, caseId).orElseThrow(() -> new ResourceNotFoundException("No existe la relación de persona en esta carpeta"));
        if (Boolean.TRUE.equals(entity.getPrincipal()) || "CLIENTE".equals(entity.getCaseRoleCode())) throw new ConflictException("No se puede modificar la relación protegida del cliente principal");
        String role = normalizeCode(request.caseRoleCode());
        Integer percentage = validateRegistryOwnershipPercentage(caseEntity, relationId, role, request.vehicleId(), request.porcentajeTitularidad());
        entity.setCaseRoleCode(role); entity.setVehicleId(request.vehicleId()); entity.setNotas(blankToNull(request.notes())); entity.setRegistryOwnershipPercentage(percentage);
        casePersonRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_personas", entity.getId(), "actualizar_persona_caso", null, caseAuditService.toJson(CaseAuditService.auditMap("caseRoleCode", role, "porcentajeTitularidad", percentage)), caseAuditService.toJson(Map.of("domain", "casefile")), httpRequest);
    }

    @Transactional
    public void removeCasePerson(Long caseId, Long relationId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.crear");
        requireThirdPartyOwnershipCase(caseEntity);
        CasePersonEntity entity = casePersonRepository.findByIdAndCaseId(relationId, caseId).orElseThrow(() -> new ResourceNotFoundException("No existe la relación de persona en esta carpeta"));
        if (Boolean.TRUE.equals(entity.getPrincipal()) || "CLIENTE".equals(entity.getCaseRoleCode())) throw new ConflictException("No se puede eliminar la relación protegida del cliente principal");
        casePersonRepository.delete(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_personas", relationId, "eliminar_persona_caso", null, null, caseAuditService.toJson(Map.of("domain", "casefile")), httpRequest);
    }

    private boolean isThirdPartyWorkshop(CaseEntity caseEntity) { return caseTypeRepository.findById(caseEntity.getCaseTypeId()).map(type -> insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(type.getCode())).orElse(false); }
    private boolean isThirdPartyLawyer(CaseEntity caseEntity) { return caseTypeRepository.findById(caseEntity.getCaseTypeId()).map(type -> insuranceRepairCasePolicy.isThirdPartyLawyerClaim(type.getCode())).orElse(false); }
    private boolean isThirdPartyOwnershipCase(CaseEntity caseEntity) { return isThirdPartyWorkshop(caseEntity) || isThirdPartyLawyer(caseEntity) || caseTypeRepository.findById(caseEntity.getCaseTypeId()).map(type -> "RECUPERO_FRANQUICIA".equals(type.getCode())).orElse(false); }
    private void requireThirdPartyOwnershipCase(CaseEntity caseEntity) { if (!isThirdPartyOwnershipCase(caseEntity)) throw new ConflictException("Esta gestión de personas sólo aplica a Reclamos de terceros o Recupero de franquicia"); }

    @Transactional(readOnly = true)
    public List<CasePersonResponse> listCasePersons(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.ver");
        return casePersonRepository.findByCaseIdOrderByIdAsc(caseId).stream()
                .map(this::toCasePersonResponse)
                .collect(java.util.stream.Collectors.toList());
    }

    private CasePersonResponse toCasePersonResponse(CasePersonEntity entity) {
        String displayName = personRepository.findById(entity.getPersonId()).map(p -> p.getNombreMostrar()).orElse(null);
        return new CasePersonResponse(
                entity.getId(),
                entity.getPersonId(),
                displayName,
                entity.getCaseRoleCode(),
                entity.getVehicleId(),
                entity.getPrincipal(),
                entity.getRegistryOwnershipPercentage(),
                entity.getNotas()
        );
    }

    @Transactional
    public void addVehicleToCase(Long caseId, CaseVehicleAddRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.crear");

        if (!vehicleRepository.existsById(request.vehicleId())) {
            throw new ResourceNotFoundException("No existe el vehiculo " + request.vehicleId());
        }

        boolean isMain = Boolean.TRUE.equals(request.isMain());
        if (isMain && caseVehicleRepository.existsByCaseIdAndPrincipalTrue(caseId)) {
            throw new ConflictException("El caso ya tiene un vehiculo principal");
        }

        CaseVehicleEntity entity = new CaseVehicleEntity();
        entity.setCaseId(caseId);
        entity.setVehicleId(request.vehicleId());
        entity.setVehicleRoleCode(normalizeCode(request.vehicleRoleCode()));
        entity.setPrincipal(isMain);
        entity.setVisualOrder(0);
        entity.setNotes(blankToNull(request.notes()));
        entity = caseVehicleRepository.save(entity);

        caseAuditService.register(
                currentUser.id(),
                caseId,
                "caso_vehiculos",
                entity.getId(),
                "agregar_vehiculo_caso",
                null,
                caseAuditService.toJson(Map.of("vehicleId", entity.getVehicleId(), "vehicleRoleCode", entity.getVehicleRoleCode(), "isMain", isMain)),
                caseAuditService.toJson(Map.of("domain", "casefile")),
                httpRequest
        );
    }

    @Transactional
    public void updateCaseIncident(Long caseId, CaseIncidentUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.crear");

        CaseTypeEntity caseType = caseTypeRepository.findById(caseEntity.getCaseTypeId())
                .orElseThrow(() -> new ResourceNotFoundException("No existe el tipo de tramite " + caseEntity.getCaseTypeId()));
        boolean thirdPartyWorkshop = insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseType.getCode());
        boolean backendOwnedPrescription = insuranceRepairCasePolicy.requiresGranizoBackendIncident(caseType.getCode()) || thirdPartyWorkshop;
        if (insuranceRepairCasePolicy.requiresGranizoBackendIncident(caseType.getCode()) && request.incidentDate() == null) {
            throw new ConflictException("incidentDate es obligatoria para " + caseType.getCode());
        }
        if (backendOwnedPrescription && request.prescriptionDate() != null) {
            throw new ConflictException("prescriptionDate es calculada por el backend para " + caseType.getCode());
        }

        CaseIncidentEntity entity = caseIncidentRepository.findByCaseId(caseId)
                .orElseGet(CaseIncidentEntity::new);
        boolean isNew = entity.getCaseId() == null;
        entity.setCaseId(caseId);
        entity.setIncidentDate(request.incidentDate());
        entity.setIncidentTime(parseTime(request.incidentTime()));
        entity.setLugar(blankToNull(request.location()));
        entity.setDinamica(blankToNull(request.dynamics()));
        entity.setObservaciones(blankToNull(request.observations()));

        LocalDate prescriptionDate = request.prescriptionDate();
        if (insuranceRepairCasePolicy.requiresGranizoBackendIncident(caseType.getCode())) {
            prescriptionDate = entity.getIncidentDate().plusYears(1);
        } else if (thirdPartyWorkshop) {
            LocalDate presentedAt = insuranceProcessingRepository.findByCaseId(caseId)
                    .map(InsuranceProcessingEntity::getPresentedAt)
                    .orElse(null);
            prescriptionDate = presentedAt == null
                    ? null
                    : presentedAt.plusYears(insuranceRepairCasePolicy.prescriptionYears(caseType.getCode()));
        } else if (insuranceRepairCasePolicy.isThirdPartyClaim(caseType.getCode())) {
            // Reclamo de terceros: la prescripcion se calcula automaticamente a 3 anios desde el siniestro.
            // Sin fecha de siniestro no hay prescripcion calculable.
            prescriptionDate = entity.getIncidentDate() == null
                    ? null
                    : entity.getIncidentDate().plusYears(insuranceRepairCasePolicy.prescriptionYears(caseType.getCode()));
        } else if (prescriptionDate == null && entity.getIncidentDate() != null && requiresProcessing(caseEntity)) {
            prescriptionDate = entity.getIncidentDate().plusYears(1);
        }
        entity.setPrescriptionDate(prescriptionDate);
        entity = caseIncidentRepository.save(entity);

        caseAuditService.register(
                currentUser.id(),
                caseId,
                "caso_siniestro",
                entity.getId(),
                "actualizar_siniestro_caso",
                null,
                caseAuditService.toJson(CaseAuditService.auditMap("incidentDate", entity.getIncidentDate(), "location", entity.getLugar())),
                caseAuditService.toJson(Map.of("domain", "casefile", "isNew", isNew)),
                httpRequest
        );
    }

    @Transactional(readOnly = true)
    public CaseIncidentResponse getCaseIncident(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "caso.ver");

        CaseIncidentEntity entity = caseIncidentRepository.findByCaseId(caseId).orElse(null);
        CaseTypeEntity caseType = caseTypeRepository.findById(caseEntity.getCaseTypeId()).orElse(null);
        boolean thirdPartyWorkshop = caseType != null && insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseType.getCode());
        InsuranceProcessingEntity processing = insuranceProcessingRepository.findByCaseId(caseId).orElse(null);

        // Calcular dias tramitando: el reclamo de terceros por abogado corre desde el ingreso del
        // expediente (legal); el resto de los tramites con seguro, desde la fecha de presentacion.
        Integer daysInProcess = entity == null ? null : entity.getDaysInProcess();
        LocalDate prescriptionDate = entity == null ? null : entity.getPrescriptionDate();
        if (thirdPartyWorkshop) {
            LocalDate presentedAt = processing == null ? null : processing.getPresentedAt();
            prescriptionDate = presentedAt == null ? null : presentedAt.plusYears(insuranceRepairCasePolicy.prescriptionYears(caseType.getCode()));
            daysInProcess = daysSincePresentation(caseEntity, presentedAt);
        }
        if (requiresProcessing(caseEntity)) {
            CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId).orElse(null);
            if (caseType != null && insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseType.getCode())
                    && legal != null && legal.getEntryDate() != null) {
                daysInProcess = (int) ChronoUnit.DAYS.between(legal.getEntryDate(), LocalDate.now());
            } else if (!thirdPartyWorkshop) {
                if (processing != null && processing.getPresentedAt() != null) {
                    daysInProcess = (int) ChronoUnit.DAYS.between(processing.getPresentedAt(), LocalDate.now());
                }
            }
        }

        return new CaseIncidentResponse(
                entity == null ? null : entity.getIncidentDate(),
                entity == null || entity.getIncidentTime() == null ? null : entity.getIncidentTime().format(DateTimeFormatter.ofPattern("HH:mm")),
                entity == null ? null : entity.getLugar(),
                entity == null ? null : entity.getDinamica(),
                entity == null ? null : entity.getObservaciones(),
                prescriptionDate,
                daysInProcess
        );
    }

    private Integer daysSincePresentation(CaseEntity caseEntity, LocalDate presentedAt) {
        if (presentedAt == null) return null;
        LocalDate endDate = caseEntity.getClosedAt() == null ? LocalDate.now() : caseEntity.getClosedAt().toLocalDate();
        return (int) ChronoUnit.DAYS.between(presentedAt, endDate);
    }

    private CaseEntity requireCase(Long caseId) {
        return caseRepository.findById(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe el caso " + caseId));
    }

    private CaseEntity requireCaseForUpdate(Long caseId) {
        return caseRepository.findByIdForUpdate(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe el caso " + caseId));
    }

    private String normalizeCode(String code) {
        return code == null || code.isBlank() ? null : code.trim().toUpperCase();
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalTime parseTime(String time) {
        if (time == null || time.isBlank()) {
            return null;
        }
        return LocalTime.parse(time.trim());
    }

    private CaseIncidentResponse toIncidentResponse(CaseIncidentEntity entity) {
        return new CaseIncidentResponse(
                entity.getIncidentDate(),
                entity.getIncidentTime() == null ? null : entity.getIncidentTime().format(DateTimeFormatter.ofPattern("HH:mm")),
                entity.getLugar(),
                entity.getDinamica(),
                entity.getObservaciones(),
                entity.getPrescriptionDate(),
                entity.getDaysInProcess()
        );
    }

    private boolean requiresProcessing(CaseEntity caseEntity) {
        CaseTypeEntity caseType = caseTypeRepository.findById(caseEntity.getCaseTypeId()).orElse(null);
        return caseType != null && Boolean.TRUE.equals(caseType.getRequiresProcessing());
    }
}
