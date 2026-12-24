package com.tallerzapata.backend.application.casefile;

import com.tallerzapata.backend.application.common.ConflictException;
import com.tallerzapata.backend.application.vehicle.VehiclePlateNormalizer;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonRepository;
import com.tallerzapata.backend.infrastructure.persistence.insurance.CaseThirdPartyEntity;
import com.tallerzapata.backend.infrastructure.persistence.insurance.CaseThirdPartyRepository;
import com.tallerzapata.backend.infrastructure.persistence.insurance.LawyerThirdPartyIncidentEntity;
import com.tallerzapata.backend.infrastructure.persistence.insurance.LawyerThirdPartyIncidentRepository;
import com.tallerzapata.backend.infrastructure.persistence.vehicle.VehicleEntity;
import com.tallerzapata.backend.infrastructure.persistence.vehicle.VehicleRepository;
import org.springframework.stereotype.Service;

import java.util.Objects;

@Service
public class LawyerThirdPartyOwnership {
    private final LawyerThirdPartyIncidentRepository incidents;
    private final CaseThirdPartyRepository thirdParties;
    private final VehicleRepository vehicles;
    private final CasePersonRepository people;

    public LawyerThirdPartyOwnership(LawyerThirdPartyIncidentRepository incidents, CaseThirdPartyRepository thirdParties,
                                     VehicleRepository vehicles, CasePersonRepository people) {
        this.incidents = incidents;
        this.thirdParties = thirdParties;
        this.vehicles = vehicles;
        this.people = people;
    }

    public void validateIncident(Long caseId, String plate, Integer percentage) {
        if (percentage == null) return;
        if (percentage < 0 || percentage > 100) {
            throw new ConflictException("El porcentaje de titularidad debe estar entre 0 y 100");
        }
        validateTotal(caseId, incidentVehicleId(caseId, plate), percentage);
    }

    public int incidentPercentageForVehicle(Long caseId, Long vehicleId) {
        if (vehicleId == null) return 0;
        return incidents.findByCaseId(caseId)
                .filter(incident -> vehicleId.equals(incidentVehicleId(caseId, incident.getThirdPartyPlate())))
                .map(LawyerThirdPartyIncidentEntity::getOwnershipPercentage)
                .orElse(0);
    }

    public void validateWorkshopVehicleLink(Long caseId, Long vehicleId) {
        if (vehicleId == null) return;
        incidents.findByCaseId(caseId)
                .filter(incident -> VehiclePlateNormalizer.normalize(incident.getThirdPartyPlate()) == null)
                .map(LawyerThirdPartyIncidentEntity::getOwnershipPercentage)
                .ifPresent(percentage -> validateTotal(caseId, vehicleId, percentage));
    }

    private void validateTotal(Long caseId, Long vehicleId, int percentage) {
        // The incident can be saved before a new third-party vehicle is created and linked.
        // In that state it does not belong to the principal vehicle or any existing owner links.
        if (vehicleId == null) return;
        int linkedPercentage = people.findByCaseIdAndCaseRoleCodeOrderByIdAsc(caseId, "TITULAR").stream()
                .filter(owner -> vehicleId.equals(owner.getVehicleId()))
                .map(CasePersonEntity::getRegistryOwnershipPercentage)
                .filter(Objects::nonNull)
                .mapToInt(Integer::intValue)
                .sum();
        if (percentage + linkedPercentage > 100) {
            throw new ConflictException("La titularidad registrada del vehiculo supera el 100%");
        }
    }

    private Long incidentVehicleId(Long caseId, String plate) {
        String normalizedPlate = VehiclePlateNormalizer.normalize(plate);
        if (normalizedPlate != null) {
            return vehicles.findByNormalizedPlate(normalizedPlate).map(VehicleEntity::getId).orElse(null);
        }
        return thirdParties.findByCaseId(caseId).map(CaseThirdPartyEntity::getThirdPartyVehicleId).orElse(null);
    }
}
